import { credentialKeys, createGenAiClient, thinkingConfigFor } from '../core/utils/genaiClient.js';
import config from '../config/index.js';
import { KeyRotator, classifyKeyFailure } from '../ingestion/embeddings/embeddingProvider.js';
import { cacheService } from '../services/cacheService.js';
import { governanceService } from '../services/governanceService.js';
import { metricsService } from '../services/metricsService.js';
import { logger } from '../core/utils/logger.js';

export class CircuitBreaker {
  constructor({ failureThreshold = 5, resetTimeoutMs = 30000, redisKey = 'dsa:cb:gemini_llm', cache = cacheService } = {}) {
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.redisKey = redisKey;
    this.cache = cache;
    this.failures = 0;
    this.state = 'CLOSED'; // CLOSED | OPEN | HALF_OPEN
    this.openedAt = 0;
    this._lastSyncAt = 0;
  }

  async syncFromRedis() {
    if (process.env.NODE_TEST_CONTEXT || !this.cache?.getRedisClient?.()) return;
    if (Date.now() - this._lastSyncAt < 2000) return;
    this._lastSyncAt = Date.now();
    try {
      const remote = await this.cache.get(this.redisKey);
      if (remote && remote.state === 'OPEN' && Number(remote.openedAt) > this.openedAt) {
        this.state = 'OPEN';
        this.openedAt = Number(remote.openedAt);
        this.failures = Math.max(this.failures, Number(remote.failures) || this.failureThreshold);
      }
    } catch { /* non-fatal */ }
  }

  _persistAsync() {
    if (process.env.NODE_TEST_CONTEXT || !this.cache?.getRedisClient?.()) return;
    this.cache
      .set(this.redisKey, { state: this.state, failures: this.failures, openedAt: this.openedAt }, 120)
      .catch(() => {});
  }

  canExecute() {
    if (this.state === 'CLOSED') return true;
    if (this.state === 'OPEN') {
      if (Date.now() - this.openedAt >= this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess() {
    const changed = this.state !== 'CLOSED' || this.failures !== 0;
    this.failures = 0;
    this.state = 'CLOSED';
    this.openedAt = 0;
    if (changed) this._persistAsync();
  }

  recordFailure() {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
    this._persistAsync();
  }
}

/**
 * Waits for a promise for at most ms, and always clears its timer. Note: @google/genai 0.2.0 cannot cancel
 * an HTTP request, so a timed-out call is abandoned (not cancelled) on the server side.
 */
export function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function extractJsonObject(rawText) {
  const text = String(rawText || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

function isEmptyField(value) {
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'string') return value.trim() === '';
  return value === undefined || value === null;
}

/** "name (string), list (array of strings)" from a zod object schema. */
export function describeSchemaFields(schema) {
  const typeName = (t) => {
    let def = t?._def;
    while (def && (def.typeName === 'ZodDefault' || def.typeName === 'ZodOptional')) def = def.innerType?._def;
    if (def?.typeName === 'ZodArray') return `array of ${typeName(def.type)}s`;
    return { ZodString: 'string', ZodNumber: 'number', ZodBoolean: 'boolean' }[def?.typeName] || 'value';
  };
  return Object.entries(schema.shape || {})
    .map(([k, t]) => `${k} (${typeName(t)})`)
    .join(', ');
}

function correctionMessage(schema, requiredFields, err) {
  const reason = err instanceof SyntaxError ? 'it was not valid JSON' : String(err.message).slice(0, 200);
  return [
    `Your previous reply was rejected because ${reason}.`,
    'Reply again with ONLY one JSON object: no prose and no code fences.',
    `Use exactly these keys: ${describeSchemaFields(schema)}.`,
    requiredFields.length ? `These must not be empty: ${requiredFields.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export class LLMHarness {
  constructor(opts = {}) {
    this.rotator = new KeyRotator(opts.apiKeys || credentialKeys(), {
      poolName: 'gemini_llm',
      onCooldownSet: opts.onCooldownSet || ((pool, idx, until) => cacheService.setKeyCooldown(pool, idx, until)),
    });
    this.primaryModel = opts.primaryModel || config.geminiModel;
    this.fallbackModel = opts.fallbackModel || config.geminiFallbackModel;
    this.thinkingLevel = opts.thinkingLevel ?? config.llmThinkingLevel;
    this.timeoutMs = opts.timeoutMs || config.llmTimeoutMs;
    this.clientFactory = opts.clientFactory || ((apiKey) => createGenAiClient(apiKey));
    this.maxRetries = opts.maxRetries || config.llmMaxRetries;
    this.breaker = opts.breaker || new CircuitBreaker({ failureThreshold: 6, resetTimeoutMs: 25000 });
    this.usageTotals = opts.usageTotals || { calls: 0, tokens: 0, failures: 0 };
    this._lastCooldownPullAt = 0;
  }

  async _syncSharedResilienceState() {
    if (process.env.NODE_TEST_CONTEXT) return;
    await this.breaker.syncFromRedis?.();
    if (Date.now() - this._lastCooldownPullAt >= 2000) {
      this._lastCooldownPullAt = Date.now();
      const remoteCooldowns = await cacheService.getKeyCooldowns('gemini_llm');
      if (remoteCooldowns && Object.keys(remoteCooldowns).length > 0) {
        this.rotator.applyRemoteCooldowns(remoteCooldowns);
      }
    }
  }

  /**
   * Returns a lightweight tier-scoped harness sharing the same KeyRotator, CircuitBreaker,
   * and usage counters so API key cooldowns stay unified across Free / Pro / Elite requests.
   */
  forTier(tierModel = {}) {
    const view = Object.create(LLMHarness.prototype);
    view.rotator = this.rotator;
    view.breaker = this.breaker;
    view.usageTotals = this.usageTotals;
    view.timeoutMs = this.timeoutMs;
    view.clientFactory = this.clientFactory;
    view.maxRetries = this.maxRetries;
    view.primaryModel = tierModel.primary || this.primaryModel;
    view.fallbackModel = tierModel.fallback || this.fallbackModel;
    view.thinkingLevel = tierModel.thinkingLevel ?? this.thinkingLevel;
    return view;
  }

  async _callGemini({
    model,
    contents,
    systemInstruction,
    maxOutputTokens = 1200,
    temperature = 0.2,
    traceId = 'N/A',
    userId = null,
    planTier = 'free',
    nodeName = 'general',
  }) {
    if (this.rotator.keys.length === 0) {
      throw new Error('LLM is not configured: set GEMINI_API_KEY or GOOGLE_GENAI_USE_VERTEXAI=true.');
    }

    await this._syncSharedResilienceState();
    const { key, index } = this.rotator.next();
    const ai = this.clientFactory(key);

    const callPromise = ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        maxOutputTokens,
        temperature,
        thinkingConfig: thinkingConfigFor(model, { ...config, llmThinkingLevel: this.thinkingLevel }),
      },
    });

    const callStart = Date.now();
    try {
      const response = await withTimeout(callPromise, this.timeoutMs, `LLM request timed out after ${this.timeoutMs}ms`);
      const latencyMs = Date.now() - callStart;
      const inputTokens = response.usageMetadata?.promptTokenCount || 0;
      const outputTokens = response.usageMetadata?.candidatesTokenCount || 0;
      const cachedTokens = response.usageMetadata?.cachedContentTokenCount || 0;
      const tokens = response.usageMetadata?.totalTokenCount || (inputTokens + outputTokens);
      this.usageTotals.calls += 1;
      this.usageTotals.tokens += tokens;
      metricsService.observe('llm', latencyMs);
      governanceService.recordAiUsage({
        traceId,
        userId,
        planTier,
        nodeName,
        model,
        provider: 'gemini',
        inputTokens,
        outputTokens,
        cachedTokens,
        totalTokens: tokens,
        latencyMs,
        status: 'ok',
      }).catch(() => {});
      return {
        text: response.text || '',
        tokens,
        model,
        provider: 'gemini',
        keyIndex: index,
      };
    } catch (err) {
      metricsService.observe('llm', Date.now() - callStart);
      err.keyIndex = index;
      throw err;
    }
  }

  async _callOpenAICompatible({ contents, systemInstruction, maxOutputTokens = 1200, temperature = 0.2 }) {
    if (!config.openaiCompatibleBaseUrl || !config.openaiCompatibleApiKey) {
      throw new Error('OpenAI-compatible fallback is not configured.');
    }

    const messages = [];
    if (systemInstruction) {
      messages.push({ role: 'system', content: systemInstruction });
    }
    for (const msg of contents) {
      const parts = msg.parts || [];
      const hasInlineImage = parts.some((p) => p.inlineData);
      if (hasInlineImage) {
        const contentArr = parts.map((p) =>
          p.inlineData
            ? {
                type: 'image_url',
                image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` },
              }
            : { type: 'text', text: p.text || '' }
        );
        messages.push({ role: msg.role === 'model' ? 'assistant' : 'user', content: contentArr });
      } else {
        const text = parts.map((p) => p.text || '').join('\n');
        messages.push({ role: msg.role === 'model' ? 'assistant' : 'user', content: text });
      }
    }

    const res = await fetch(`${config.openaiCompatibleBaseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openaiCompatibleApiKey}`,
      },
      body: JSON.stringify({
        model: config.openaiCompatibleModel || 'gpt-4o-mini',
        messages,
        max_tokens: maxOutputTokens,
        temperature,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`OpenAI-compatible HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content || '';
    const tokens = data.usage?.total_tokens || 0;
    this.usageTotals.calls += 1;
    this.usageTotals.tokens += tokens;
    return { text, tokens, model: config.openaiCompatibleModel, provider: 'openai-compatible' };
  }

  async generate({
    contents,
    systemInstruction,
    maxOutputTokens = 1200,
    temperature = 0.2,
    traceId = 'N/A',
    userId = null,
    planTier = 'free',
    nodeName = 'general',
  }) {
    await this._syncSharedResilienceState();
    if (!this.breaker.canExecute()) {
      throw new Error('LLM CircuitBreaker is OPEN due to repeated upstream failures.');
    }

    const models = [this.primaryModel, this.fallbackModel].filter(Boolean);
    let lastError;

    for (let attempt = 1; attempt <= this.maxRetries; attempt += 1) {
      const model = models[(attempt - 1) % models.length];
      try {
        const result = await this._callGemini({
          model,
          contents,
          systemInstruction,
          maxOutputTokens,
          temperature,
          traceId,
          userId,
          planTier,
          nodeName,
        });
        this.breaker.recordSuccess();
        return result;
      } catch (err) {
        lastError = err;
        const msg = err?.message || String(err);
        const failure = classifyKeyFailure(err);
        logger.warn({ event: 'llm_attempt_failed', traceId, attempt, model, keyIndex: err.keyIndex, failure: failure.kind, error: msg });
        if (failure.kind !== 'other') {
          // Bench this key until its limit resets; the next attempt goes to the next free key.
          this.rotator.markRateLimited(err.keyIndex ?? -1, failure.cooldownMs, `llm_${failure.reason}`);
          // No key left (or a single credential, e.g. Vertex AI): retrying now cannot succeed.
          if (!this.rotator.hasAvailableKey()) break;
        }
        if (attempt < this.maxRetries) {
          const waitMs = failure.kind !== 'other' ? 250 : Math.min(4000, 600 * attempt);
          await new Promise((r) => setTimeout(r, waitMs));
        }
      }
    }

    if (config.openaiCompatibleBaseUrl && config.openaiCompatibleApiKey) {
      try {
        const fallback = await this._callOpenAICompatible({ contents, systemInstruction, maxOutputTokens, temperature });
        this.breaker.recordSuccess();
        return fallback;
      } catch (err) {
        lastError = err;
      }
    }

    this.usageTotals.failures += 1;
    this.breaker.recordFailure();
    throw lastError || new Error('All LLM provider attempts failed');
  }

  async _callGeminiStream({ model, contents, systemInstruction, maxOutputTokens = 1600, temperature = 0.2, onToken }) {
    if (this.rotator.keys.length === 0) {
      throw new Error('LLM is not configured: set GEMINI_API_KEY or GOOGLE_GENAI_USE_VERTEXAI=true.');
    }

    const { key, index } = this.rotator.next();
    const ai = this.clientFactory(key);
    const deadline = Date.now() + this.timeoutMs;
    const timedOut = `LLM stream timed out after ${this.timeoutMs}ms`;
    let iterator = null;

    try {
      const stream = await withTimeout(ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction,
          maxOutputTokens,
          temperature,
          thinkingConfig: thinkingConfigFor(model, { ...config, llmThinkingLevel: this.thinkingLevel }),
        },
      }), this.timeoutMs, timedOut);

      let fullText = '';
      let tokens = 0;
      iterator = stream[Symbol.asyncIterator]();
      // Each wait for the next chunk is bounded by the time left, so a stream that goes silent cannot hang.
      for (;;) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error(timedOut);
        const { value: chunk, done } = await withTimeout(iterator.next(), remaining, timedOut);
        if (done) break;
        const delta = chunk?.text || '';
        if (delta) {
          fullText += delta;
          if (typeof onToken === 'function') {
            onToken(delta);
          }
        }
        if (chunk?.usageMetadata?.totalTokenCount) {
          tokens = chunk.usageMetadata.totalTokenCount;
        }
      }
      iterator = null;

      this.usageTotals.calls += 1;
      this.usageTotals.tokens += tokens;
      return {
        text: fullText,
        tokens,
        model,
        provider: 'gemini',
        keyIndex: index,
      };
    } catch (err) {
      // Stop reading an abandoned stream (do not wait: a stalled stream may never settle).
      iterator?.return?.().catch(() => {});
      err.keyIndex = index;
      throw err;
    }
  }

  async generateStream({ contents, systemInstruction, maxOutputTokens = 1600, temperature = 0.2, traceId = 'N/A', onToken }) {
    if (!this.breaker.canExecute()) {
      throw new Error('LLM CircuitBreaker is OPEN due to repeated upstream failures.');
    }

    const models = [this.primaryModel, this.fallbackModel].filter(Boolean);
    let lastError;

    for (let attempt = 1; attempt <= this.maxRetries; attempt += 1) {
      const model = models[(attempt - 1) % models.length];
      let emittedAny = false;
      try {
        const result = await this._callGeminiStream({
          model,
          contents,
          systemInstruction,
          maxOutputTokens,
          temperature,
          onToken: (delta) => {
            emittedAny = true;
            if (typeof onToken === 'function') onToken(delta);
          },
        });
        this.breaker.recordSuccess();
        return result;
      } catch (err) {
        lastError = err;
        // If partial tokens were already streamed to client, avoid retrying a second divergent answer
        if (emittedAny) {
          this.usageTotals.failures += 1;
          throw err;
        }
        const msg = err?.message || String(err);
        const failure = classifyKeyFailure(err);
        logger.warn({ event: 'llm_stream_attempt_failed', traceId, attempt, model, keyIndex: err.keyIndex, failure: failure.kind, error: msg });
        if (failure.kind !== 'other') {
          // Bench this key until its limit resets; the next attempt goes to the next free key.
          this.rotator.markRateLimited(err.keyIndex ?? -1, failure.cooldownMs, `llm_${failure.reason}`);
          // No key left (or a single credential, e.g. Vertex AI): retrying now cannot succeed.
          if (!this.rotator.hasAvailableKey()) break;
        }
        if (attempt < this.maxRetries) {
          const waitMs = failure.kind !== 'other' ? 250 : Math.min(4000, 600 * attempt);
          await new Promise((r) => setTimeout(r, waitMs));
        }
      }
    }

    if (config.openaiCompatibleBaseUrl && config.openaiCompatibleApiKey) {
      try {
        const fallback = await this._callOpenAICompatible({ contents, systemInstruction, maxOutputTokens, temperature });
        if (fallback.text && typeof onToken === 'function') onToken(fallback.text);
        this.breaker.recordSuccess();
        return fallback;
      } catch (err) {
        lastError = err;
      }
    }

    this.usageTotals.failures += 1;
    this.breaker.recordFailure();
    throw lastError || new Error('All LLM stream provider attempts failed');
  }

  /**
   * Asks the model for JSON and validates it. A reply that is not JSON, does not match the schema, or
   * leaves a requiredFields entry empty gets ONE corrective retry that names the exact fields; after that
   * the fallbackValue is used. Model/network errors are not retried here (generate() already retries them).
   */
  async generateStructured({
    contents,
    systemInstruction,
    schema,
    maxOutputTokens = 900,
    traceId = 'N/A',
    fallbackValue = null,
    requiredFields = [],
  }) {
    let tokens = 0;
    let attemptContents = contents;
    let lastError = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      let res;
      try {
        res = await this.generate({ contents: attemptContents, systemInstruction, maxOutputTokens, temperature: 0.1, traceId });
      } catch (err) {
        lastError = err;
        break;
      }
      tokens += res.tokens || 0;
      try {
        const raw = extractJsonObject(res.text);
        const validated = schema.parse(raw);
        // Check what the model actually wrote: schema defaults must not hide a missing key.
        const missing = requiredFields.filter((f) => isEmptyField(raw?.[f]));
        if (missing.length > 0) throw new Error(`required fields are missing or empty: ${missing.join(', ')}`);
        return { data: validated, tokens, model: res.model };
      } catch (err) {
        lastError = err;
        logger.warn({ event: 'structured_output_rejected', traceId, attempt, error: String(err.message).slice(0, 300) });
        attemptContents = [
          ...contents,
          ...(String(res.text || '').trim()
            ? [{ role: 'model', parts: [{ text: String(res.text).slice(0, 2000) }] }]
            : []),
          { role: 'user', parts: [{ text: correctionMessage(schema, requiredFields, err) }] },
        ];
      }
    }
    logger.warn({ event: 'structured_output_fallback', traceId, error: lastError?.message });
    if (fallbackValue !== null) {
      return { data: schema.parse(fallbackValue), tokens, model: 'fallback-heuristic' };
    }
    throw lastError;
  }
}

export const defaultLlmHarness = new LLMHarness();
