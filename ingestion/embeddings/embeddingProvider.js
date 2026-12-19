import crypto from 'node:crypto';
import { Embeddings } from '@langchain/core/embeddings';
import { credentialKeys, createGenAiClient } from '../../core/utils/genaiClient.js';
import config from '../../config/index.js';
import { logger } from '../../core/utils/logger.js';

export function validateEmbeddingVector(vector, expectedDim = config.embeddingDimension) {
  if (!Array.isArray(vector) || vector.length !== expectedDim) {
    throw new Error(`Embedding dimension validation failed: expected ${expectedDim}, got ${vector?.length ?? 'invalid'}`);
  }
  for (let i = 0; i < vector.length; i += 1) {
    if (!Number.isFinite(vector[i])) {
      throw new Error(`Embedding contains non-finite value at index ${i}`);
    }
  }
  return vector;
}

const MINUTE_MS = 60 * 1000;

/**
 * Why a key failed, and how long to keep it out of the rotation:
 *  - rate:   per-minute limit hit (429). Benched until the reset time Google returns ("retry in Ns" /
 *            retryDelay), else 20 s.
 *  - daily:  per-day quota used up. Benched for an hour (the quota resets once a day).
 *  - auth:   key rejected (invalid, disabled, or no access). Benched for 10 minutes.
 *  - other:  not the key's fault (timeout, 5xx, bad request); the key stays in the rotation.
 */
export function classifyKeyFailure(err) {
  const msg = err?.message || String(err || '');
  const status = Number(err?.status ?? err?.code) || 0;
  if (status === 429 || /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    if (/PerDay|per[ _-]?day|daily/i.test(msg)) {
      return { kind: 'daily', cooldownMs: 60 * MINUTE_MS, reason: 'daily_quota' };
    }
    const delay = msg.match(/retry in ([0-9.]+)\s*s/i) || msg.match(/"retryDelay"\s*:\s*"([0-9.]+)s"/);
    const cooldownMs = delay ? Math.min(10 * MINUTE_MS, Math.ceil(parseFloat(delay[1])) * 1000 + 1000) : 20000;
    return { kind: 'rate', cooldownMs, reason: 'rate_limit' };
  }
  if (status === 401 || status === 403 || /PERMISSION_DENIED|UNAUTHENTICATED|API_KEY_INVALID|API key not valid/i.test(msg)) {
    return { kind: 'auth', cooldownMs: 10 * MINUTE_MS, reason: 'key_rejected' };
  }
  return { kind: 'other', cooldownMs: 0, reason: 'other' };
}

export class KeyRotator {
  constructor(keys = [], opts = {}) {
    this.keys = keys.filter(Boolean);
    this.index = 0;
    this.cooldowns = new Map(); // index -> timestamp ms
    this.poolName = opts.poolName || 'default';
    this.onCooldownSet = opts.onCooldownSet || null; // async (poolName, keyIndex, untilMs)
  }

  /** Merges newer remote cooldown timestamps (e.g. pulled from Redis) into local state. */
  applyRemoteCooldowns(mapObj = {}) {
    const now = Date.now();
    for (const [idxStr, untilMs] of Object.entries(mapObj || {})) {
      const idx = Number(idxStr);
      const ts = Number(untilMs);
      if (Number.isInteger(idx) && ts > now && ts > (this.cooldowns.get(idx) || 0)) {
        this.cooldowns.set(idx, ts);
      }
    }
  }

  current() {
    if (this.keys.length === 0) return '';
    return this.keys[this.index % this.keys.length];
  }

  /**
   * Round-robin selection preferring keys not currently in rate-limit cooldown.
   */
  next() {
    if (this.keys.length === 0) return { key: '', index: -1 };
    const now = Date.now();
    for (let offset = 0; offset < this.keys.length; offset += 1) {
      const candidateIdx = (this.index + offset) % this.keys.length;
      const cooldownUntil = this.cooldowns.get(candidateIdx) || 0;
      if (cooldownUntil <= now) {
        this.index = (candidateIdx + 1) % this.keys.length;
        return { key: this.keys[candidateIdx], index: candidateIdx };
      }
    }
    // All keys cooling down: pick the one whose cooldown expires earliest
    let bestIdx = 0;
    let earliest = Infinity;
    for (let i = 0; i < this.keys.length; i += 1) {
      const until = this.cooldowns.get(i) || 0;
      if (until < earliest) {
        earliest = until;
        bestIdx = i;
      }
    }
    this.index = (bestIdx + 1) % this.keys.length;
    return { key: this.keys[bestIdx], index: bestIdx };
  }

  markRateLimited(keyIndex, cooldownMs = 20000, reason = 'rate_limit') {
    if (keyIndex >= 0 && keyIndex < this.keys.length) {
      const untilMs = Date.now() + cooldownMs;
      this.cooldowns.set(keyIndex, untilMs);
      if (typeof this.onCooldownSet === 'function') {
        Promise.resolve(this.onCooldownSet(this.poolName, keyIndex, untilMs)).catch(() => {});
      }
      logger.warn({ event: 'api_key_cooldown', pool: this.poolName, keyIndex, cooldownMs, reason });
    }
    // No extra rotate(): next() already moved past this key and skips benched keys. Rotating again here
    // would skip the next healthy key as well.
    return this.current();
  }

  /** True if at least one key is not benched right now. */
  hasAvailableKey(now = Date.now()) {
    for (let i = 0; i < this.keys.length; i += 1) {
      if ((this.cooldowns.get(i) || 0) <= now) return true;
    }
    return false;
  }

  rotate(reason = 'rate_limit') {
    if (this.keys.length <= 1) return this.current();
    this.index = (this.index + 1) % this.keys.length;
    logger.warn({ event: 'api_key_rotated', newIndex: this.index, reason });
    return this.current();
  }

  getStatus() {
    const now = Date.now();
    const activeCooldowns = [];
    for (let i = 0; i < this.keys.length; i += 1) {
      const until = this.cooldowns.get(i) || 0;
      if (until > now) activeCooldowns.push({ keyIndex: i, remainingMs: until - now });
    }
    return {
      totalKeys: this.keys.length,
      currentIndex: this.index,
      coolingDown: activeCooldowns,
    };
  }
}

export class GeminiEmbeddingProvider extends Embeddings {
  constructor(opts = {}) {
    super(opts);
    this.modelName = opts.modelName || config.embeddingModel;
    this.modelVersion = opts.modelVersion || config.embeddingModelVersion;
    this.dimension = opts.dimension || config.embeddingDimension;
    this.batchSize = opts.batchSize || config.embeddingBatchSize;
    this.batchDelayMs = opts.batchDelayMs ?? config.embeddingBatchDelayMs;
    this.rotator = new KeyRotator(opts.apiKeys || credentialKeys());
    this.stats = { embedded: 0, failed: 0, retries: 0 };
  }

  getMetadata() {
    return {
      provider: 'gemini',
      modelName: this.modelName,
      modelVersion: this.modelVersion,
      dimension: this.dimension,
    };
  }

  async _embedSingleWithRetry(text, maxRetries = 4) {
    if (this.rotator.keys.length === 0) {
      throw new Error('Embeddings are not configured: set GEMINI_API_KEY or GOOGLE_GENAI_USE_VERTEXAI=true.');
    }

    for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
      const { key, index } = this.rotator.next();
      try {
        const ai = createGenAiClient(key, config, { purpose: 'embed' });
        const res = await ai.models.embedContent({
          model: this.modelName,
          contents: text,
          config: { outputDimensionality: this.dimension },
        });
        const values = res.embeddings?.[0]?.values;
        validateEmbeddingVector(values, this.dimension);
        this.stats.embedded += 1;
        return values;
      } catch (err) {
        this.stats.retries += 1;
        const failure = classifyKeyFailure(err);
        if (failure.kind !== 'other') {
          this.rotator.markRateLimited(index, failure.cooldownMs, `embedding_${failure.reason}`);
          const otherKeyFree = this.rotator.hasAvailableKey();
          // Every key is out for the day or rejected: waiting a few seconds cannot help.
          if (!otherKeyFree && failure.kind !== 'rate') {
            this.stats.failed += 1;
            throw err;
          }
          if (attempt < maxRetries) {
            // Another key is free: switch at once. All keys rate-limited: wait for the earliest reset (max 15 s).
            const backoffMs = otherKeyFree ? 300 : Math.min(15000, failure.cooldownMs);
            await new Promise((r) => setTimeout(r, backoffMs));
            continue;
          }
        }
        if (attempt >= maxRetries) {
          this.stats.failed += 1;
          throw err;
        }
        await new Promise((r) => setTimeout(r, 500 * attempt));
      }
    }
    throw new Error('Embedding failed unexpectedly');
  }

  async embedQuery(text) {
    return this._embedSingleWithRetry(text);
  }

  async embedDocuments(texts, onProgress = null) {
    const vectors = [];
    for (let i = 0; i < texts.length; i += this.batchSize) {
      const batch = texts.slice(i, i + this.batchSize);
      const batchVectors = await Promise.all(batch.map((t) => this._embedSingleWithRetry(t)));
      vectors.push(...batchVectors);
      if (onProgress) {
        onProgress({ completed: Math.min(i + this.batchSize, texts.length), total: texts.length, stats: { ...this.stats } });
      }
      if (i + this.batchSize < texts.length && this.batchDelayMs > 0) {
        await new Promise((r) => setTimeout(r, this.batchDelayMs));
      }
    }
    return vectors;
  }
}

/**
 * Offline deterministic hash-projection embedding provider for unit/integration tests
 * without external API credentials. Tagged with modelName='local-hash-768' so it never
 * mixes silently with Gemini embeddings.
 */
export class LocalHashEmbeddingProvider extends Embeddings {
  constructor(opts = {}) {
    super(opts);
    this.modelName = 'local-hash-768';
    this.modelVersion = 'v1';
    this.dimension = opts.dimension || config.embeddingDimension;
    this.stats = { embedded: 0, failed: 0, retries: 0 };
  }

  getMetadata() {
    return {
      provider: 'local-hash',
      modelName: this.modelName,
      modelVersion: this.modelVersion,
      dimension: this.dimension,
    };
  }

  _vectorize(text) {
    const vec = new Array(this.dimension).fill(0);
    const tokens = String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9_+#\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    for (const token of tokens) {
      const digest = crypto.createHash('sha256').update(token).digest();
      const idx1 = digest.readUInt16BE(0) % this.dimension;
      const idx2 = digest.readUInt16BE(2) % this.dimension;
      const sign = digest[4] % 2 === 0 ? 1 : -1;
      vec[idx1] += 1 * sign;
      vec[idx2] += 0.5 * sign;
    }

    const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
    const normalized = vec.map((v) => v / norm);
    validateEmbeddingVector(normalized, this.dimension);
    this.stats.embedded += 1;
    return normalized;
  }

  async embedQuery(text) {
    return this._vectorize(text);
  }

  async embedDocuments(texts) {
    return texts.map((t) => this._vectorize(t));
  }
}

export function createEmbeddingProvider(providerType = config.embeddingProvider, opts = {}) {
  if (providerType === 'local-hash') {
    return new LocalHashEmbeddingProvider(opts);
  }
  return new GeminiEmbeddingProvider(opts);
}
