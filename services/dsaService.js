import config from '../config/index.js';
import { query as pgQuery, checkDatabaseHealth } from '../db/pool.js';
import { createVectorStore, sha256 } from '../db/vectorStore.js';
import { createEmbeddingProvider } from '../ingestion/embeddings/embeddingProvider.js';
import { createJobQueue } from '../ingestion/queue/jobQueue.js';
import { runIngestionForSource } from '../ingestion/pipeline.js';
import { createMultiAgentSwarm } from '../core/multiAgentGraph.js';
import { defaultCheckpointer } from '../core/pgCheckpointer.js';
import { defaultLlmHarness } from '../prompts/llmHarness.js';
import { getPromptTemplate } from '../prompts/templates/index.js';
import { wrapUntrustedBlock } from '../prompts/contextBuilder.js';
import { evaluateInputGuardrail, scrubSensitiveOutput } from '../prompts/guardrails.js';
import { CodeAnalysisSchema, ProblemSolutionSchema } from '../prompts/schemas.js';
import { executeInSandbox } from '../execution/sandboxRunner.js';
import { getLanguageAdapter, ALLOWED_LANGUAGES } from '../execution/languages.js';
import { cacheService } from './cacheService.js';
import { metricsService } from './metricsService.js';

export class DsaApplicationService {
  constructor(deps = {}) {
    this.vectorStore = deps.vectorStore || createVectorStore();
    this.embeddingProvider = deps.embeddingProvider || createEmbeddingProvider();
    this.llmHarness = deps.llmHarness || defaultLlmHarness;
    this.checkpointer = deps.checkpointer || defaultCheckpointer;
    this.jobQueue = deps.jobQueue || createJobQueue();
  }

  async recordAudit({
    traceId,
    actor = 'API',
    agentOrTool,
    status = 'SUCCESS',
    durationMs = 0,
    tokenUsage = 0,
    userId = 'anonymous',
    inputPreview = '',
    outputPreview = '',
    metadata = {},
  }) {
    try {
      await pgQuery(
        `INSERT INTO audit_logs (trace_id, actor, agent_or_tool, status, duration_ms, token_usage, user_id, input_preview, output_preview, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
        [
          traceId,
          actor,
          agentOrTool,
          status,
          Math.round(durationMs),
          Math.round(tokenUsage),
          userId,
          scrubSensitiveOutput(String(inputPreview || '').slice(0, 200)),
          scrubSensitiveOutput(String(outputPreview || '').slice(0, 200)),
          JSON.stringify(metadata || {}),
        ]
      );
    } catch {
      // Non-fatal when running unit/e2e tests without live PostgreSQL
    }
  }

  async chatOrSolve({
    question,
    submittedCode = '',
    language = 'python',
    hintMode = false,
    revealSolution = false,
    executeCode = false,
    problemKey = null,
    threadId = 'default-thread',
    userId = 'anonymous',
    filters = {},
    retrievalMode = 'hybrid',
    history = [],
    traceId = `trace-${Date.now()}`,
    onEvent = null,
  }) {
    const start = Date.now();
    metricsService.inc('requestsTotal');

    const latestCkpt = await this.checkpointer.loadLatestCheckpoint(threadId);
    const conversationSummary = latestCkpt?.state_payload?.summary || '';

    const swarm = createMultiAgentSwarm({
      llmHarness: this.llmHarness,
      vectorStore: this.vectorStore,
      embeddingProvider: this.embeddingProvider,
      checkpointer: this.checkpointer,
      onEvent,
    });

    const result = await swarm.invoke({
      userQuery: question,
      submittedCode,
      language: getLanguageAdapter(language).id,
      hintMode: Boolean(hintMode),
      revealSolution: Boolean(revealSolution),
      executeCode: Boolean(executeCode),
      problemKey,
      filters,
      retrievalMode,
      threadId,
      userId,
      traceId,
      conversationSummary,
      history,
    });

    const durationMs = Date.now() - start;
    metricsService.observe('graphExecution', durationMs);
    metricsService.inc('llmCalls', result.modelCalls || 0);
    metricsService.inc('tokensConsumed', result.cumulativeTokens || 0);

    const status = result.guardrailReport?.allowed === false ? 'BLOCKED' : 'SUCCESS';
    await this.recordAudit({
      traceId,
      actor: 'LangGraph',
      agentOrTool: result.intentClassification?.intent || 'MultiAgentSwarm',
      status,
      durationMs,
      tokenUsage: result.cumulativeTokens || 0,
      userId,
      inputPreview: question,
      outputPreview: result.finalAnswer,
      metadata: {
        threadId,
        guardrailReport: result.guardrailReport || null,
        citationsCount: (result.citations || []).length,
      },
    });

    return {
      traceId,
      threadId,
      answer: result.finalAnswer,
      intent: result.intentClassification?.intent || 'CONCEPTUAL_DSA',
      nextRoute: result.intentClassification?.intent || 'CONCEPTUAL_DSA',
      guardrailReport: result.guardrailReport || { allowed: true, flags: [] },
      queryPlan: result.queryPlan,
      problemSolution: result.problemSolution,
      codeAnalysis: result.codeAnalysis,
      validationResult: result.validationResult,
      citations: result.citations || [],
      retrievedChunks: result.retrievedChunks || [],
      retrievedContext: result.retrievedContext || '',
      agentTrace: result.agentTrace || [],
      cumulativeTokens: result.cumulativeTokens || 0,
      durationMs,
      history: result.history || [],
    };
  }

  async queryKnowledgeBase({ query, topK = 6, filters = {}, mode = 'hybrid', traceId = `ret-${Date.now()}` }) {
    const start = Date.now();
    metricsService.inc('retrievalCalls');

    const cacheKey = `rag:${mode}:${topK}:${sha256(query + JSON.stringify(filters))}`;
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    let queryVector = null;
    if (mode !== 'lexical') {
      try {
        queryVector = await this.embeddingProvider.embedQuery(query);
      } catch (err) {
        metricsService.inc('embeddingFailures');
        if (mode === 'dense') throw err;
        mode = 'lexical'; // Graceful degradation to PostgreSQL FTS when embedding provider fails
      }
    }

    const matches = await this.vectorStore.hybridSearch(query, queryVector, {
      mode,
      finalTopK: Number(topK),
      filters,
    });

    metricsService.observe('retrieval', Date.now() - start);
    const payload = { query, mode, matches, traceId, cached: false };
    await cacheService.set(cacheKey, payload, 180);
    return payload;
  }

  async searchProblems({ query = '', difficulty = '', topic = '', limit = 20 }) {
    const clauses = [];
    const params = [];
    let idx = 1;

    if (query.trim()) {
      clauses.push(`(title ILIKE $${idx} OR statement ILIKE $${idx})`);
      params.push(`%${query.trim()}%`);
      idx += 1;
    }
    if (difficulty) {
      clauses.push(`difficulty = $${idx++}`);
      params.push(difficulty);
    }
    if (topic) {
      clauses.push(`topics ? $${idx++}`);
      params.push(topic);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await pgQuery(
      `SELECT problem_key, title, source_platform, source_url, difficulty, rating, topics, statement, constraints_text, hints, test_cases
       FROM dsa_problems
       ${whereSql}
       ORDER BY rating ASC NULLS LAST, title ASC
       LIMIT $${idx}`,
      [...params, Number(limit)]
    );
    return res.rows;
  }

  async getProblemContext({ problemKey }) {
    const probRes = await pgQuery('SELECT * FROM dsa_problems WHERE problem_key = $1', [problemKey]);
    const problem = probRes.rows[0] || null;
    if (!problem) {
      throw new Error(`Problem not found: ${problemKey}`);
    }

    let ragMatches = [];
    try {
      const searchText = `${problem.title} ${(problem.topics || []).join(' ')}`;
      const rag = await this.queryKnowledgeBase({ query: searchText, topK: 4 });
      ragMatches = rag.matches;
    } catch {
      ragMatches = [];
    }

    return { problem, relatedKnowledge: ragMatches };
  }

  async analyzeCode({ codeOrDescription, language = 'python', traceId = `ana-${Date.now()}` }) {
    const guard = evaluateInputGuardrail({ query: codeOrDescription, submittedCode: codeOrDescription });
    if (!guard.allowed) {
      throw Object.assign(new Error(guard.safeMessage), { statusCode: 400 });
    }
    const adapter = getLanguageAdapter(language);
    const tpl = getPromptTemplate('code_analyzer');
    const res = await this.llmHarness.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [{ text: `Language: ${adapter.id}\n\n${wrapUntrustedBlock('code', codeOrDescription)}` }],
        },
      ],
      systemInstruction: tpl.system,
      schema: CodeAnalysisSchema,
      maxOutputTokens: 1000,
      traceId,
    });
    return {
      language: adapter.id,
      analysis: res.data,
      tokens: res.tokens,
      model: res.model,
      traceId,
    };
  }

  async generateProgressiveHints({ problemStatement = '', problemKey = null, hintLevel = 1, language = 'python', traceId = `hint-${Date.now()}` }) {
    if (problemStatement) {
      const guard = evaluateInputGuardrail({ query: problemStatement });
      if (!guard.allowed) {
        throw Object.assign(new Error(guard.safeMessage), { statusCode: 400 });
      }
    }
    if (problemKey) {
      const probRes = await pgQuery('SELECT title, hints, topics, constraints_text FROM dsa_problems WHERE problem_key = $1', [problemKey]);
      if (probRes.rows[0]?.hints?.length) {
        const allHints = probRes.rows[0].hints;
        const clamped = Math.max(1, Math.min(allHints.length, Number(hintLevel)));
        return {
          problemKey,
          title: probRes.rows[0].title,
          hintLevel: clamped,
          totalHints: allHints.length,
          hints: allHints.slice(0, clamped),
          source: 'curated-catalog',
          traceId,
        };
      }
    }

    const tpl = getPromptTemplate('problem_solver');
    const res = await this.llmHarness.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Generate 3 progressive hints (do NOT only give final code) for:\n${wrapUntrustedBlock('problem', problemStatement)}\nLanguage: ${language}`,
            },
          ],
        },
      ],
      systemInstruction: tpl.system,
      schema: ProblemSolutionSchema,
      maxOutputTokens: 800,
      traceId,
    });

    const hints = res.data.progressiveHints || [];
    const clamped = Math.max(1, Math.min(hints.length || 1, Number(hintLevel)));
    return {
      problemKey,
      hintLevel: clamped,
      totalHints: hints.length,
      hints: hints.slice(0, clamped),
      recognizedPatterns: res.data.recognizedPatterns,
      source: 'llm-generated',
      traceId,
    };
  }

  async validateSolution({ code, language = 'python', problemKey = null, testCases = null, execute = true, traceId = `val-${Date.now()}` }) {
    const guard = evaluateInputGuardrail({ query: 'validate solution', submittedCode: code });
    if (!guard.allowed || guard.unsafeCodeForSandbox) {
      return {
        executed: false,
        executionStatus: 'blocked_by_guardrail',
        language: getLanguageAdapter(language).id,
        staticOnly: true,
        message: guard.safeMessage || 'Execution blocked by guardrail: restricted OS/network/env API detected.',
        traceId,
      };
    }
    const adapter = getLanguageAdapter(language);
    let resolvedCases = testCases;
    if (!resolvedCases && problemKey) {
      try {
        const res = await pgQuery('SELECT test_cases FROM dsa_problems WHERE problem_key = $1', [problemKey]);
        if (res.rows[0]?.test_cases?.length) {
          resolvedCases = res.rows[0].test_cases;
        }
      } catch {
        // Fallback to deterministic suites inside sandboxRunner
      }
    }

    metricsService.inc('sandboxExecutions');
    if (!execute) {
      return {
        executed: false,
        executionStatus: 'not_run',
        language: adapter.id,
        staticOnly: true,
        message: 'Static validation requested (execute=false).',
        traceId,
      };
    }

    const execRes = await executeInSandbox({
      code,
      language: adapter.id,
      problemKey,
      testCases: resolvedCases,
      traceId,
    });
    return { ...execRes, traceId };
  }

  async triggerSourceSync({ sourceConfig, mode = 'incremental', asyncQueue = false, triggeredBy = 'system' }) {
    if (asyncQueue) {
      const sourceRow = await this.vectorStore.ensureSource({
        sourceKey: sourceConfig.sourceKey,
        name: sourceConfig.name || sourceConfig.sourceKey,
        sourceType: sourceConfig.sourceType,
        connectorType: sourceConfig.connectorType || sourceConfig.sourceType,
        uri: sourceConfig.uri,
        license: sourceConfig.license,
        attribution: sourceConfig.attribution,
        sourceConfig,
      });
      const job = await this.jobQueue.enqueue({
        sourceId: sourceRow.id,
        jobType: mode,
        payload: { sourceConfig, triggeredBy },
      });
      return { queued: true, job };
    }
    return runIngestionForSource(sourceConfig, { mode, vectorStore: this.vectorStore, embeddingProvider: this.embeddingProvider, jobQueue: this.jobQueue });
  }

  async listConversations({ userId, role = 'user', limit = 25 }) {
    return this.checkpointer.listUserConversations({ userId, role, limit });
  }

  async createConversation({ conversationId, userId, title, mode, preferredLanguage }) {
    return this.checkpointer.createConversation({ conversationId, userId, title, mode, preferredLanguage });
  }

  async updateConversation({ conversationId, userId, role, title, mode, preferredLanguage }) {
    return this.checkpointer.updateConversation({ conversationId, userId, role, title, mode, preferredLanguage });
  }

  async deleteConversation({ conversationId, userId, role }) {
    return this.checkpointer.deleteConversation({ conversationId, userId, role });
  }

  async getConversationDetail({ conversationId, userId, role = 'user', limit = 30 }) {
    return this.checkpointer.getConversationWithTurns({ conversationId, userId, role, limit });
  }

  async listIngestionJobs(limit = 20) {
    return this.jobQueue.listJobs(limit);
  }

  async getPlatformStats() {
    const dbHealth = await checkDatabaseHealth();
    let storeStats = {
      backend: config.vectorStoreBackend,
      dimension: config.embeddingDimension,
      totalRecordCount: 0,
      sourcesCount: 0,
      documentsCount: 0,
      problemsCount: 0,
    };

    if (dbHealth.healthy || config.vectorStoreBackend === 'pinecone') {
      try {
        storeStats = await this.vectorStore.getStats();
      } catch {
        // Keep graceful fallback stats if vector store unreachable
      }
    }

    return {
      ...storeStats,
      database: dbHealth,
      sandboxMode: config.sandboxMode,
      authMode: config.authMode,
      guardrailsEnabled: true,
      supportedLanguages: ALLOWED_LANGUAGES,
      cacheMode: cacheService.getMode(),
      queueMode: config.sqsQueueUrl ? 'sqs' : 'postgresql-local',
      metrics: metricsService.snapshot(),
    };
  }
}

export const dsaService = new DsaApplicationService();
