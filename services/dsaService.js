import config from '../config/index.js';
import { query as pgQuery, checkDatabaseHealth } from '../db/pool.js';
import { createVectorStore, sha256 } from '../db/vectorStore.js';
import { createEmbeddingProvider, LocalHashEmbeddingProvider } from '../ingestion/embeddings/embeddingProvider.js';
import { createJobQueue } from '../ingestion/queue/jobQueue.js';
import { runIngestionForSource } from '../ingestion/pipeline.js';
import { chunkStructuredDocument } from '../ingestion/chunkers/structureChunker.js';
import { chunkCodeDocument } from '../ingestion/chunkers/codeChunker.js';
import { redactPII } from '../core/utils/piiRedactor.js';
import { createMultiAgentSwarm } from '../core/multiAgentGraph.js';
import { defaultCheckpointer } from '../core/pgCheckpointer.js';
import { defaultLlmHarness } from '../prompts/llmHarness.js';
import { getPromptTemplate } from '../prompts/templates/index.js';
import { wrapUntrustedBlock } from '../prompts/contextBuilder.js';
import { evaluateInputGuardrail, scrubSensitiveOutput } from '../prompts/guardrails.js';
import { CodeAnalysisSchema, ProblemSolutionSchema } from '../prompts/schemas.js';
import { executeInSandbox } from '../execution/sandboxRunner.js';
import { getLanguageAdapter, ALLOWED_LANGUAGES } from '../execution/languages.js';
import { cacheService, cosineSimilarity } from './cacheService.js';
import { metricsService } from './metricsService.js';
import { learnerMemoryService, classifyBugPatterns } from './learnerMemoryService.js';

export class DsaApplicationService {
  constructor(deps = {}) {
    this.vectorStore = deps.vectorStore || createVectorStore();
    this.embeddingProvider = deps.embeddingProvider || createEmbeddingProvider();
    this.llmHarness = deps.llmHarness || defaultLlmHarness;
    this.checkpointer = deps.checkpointer || defaultCheckpointer;
    this.jobQueue = deps.jobQueue || createJobQueue();
    this.learnerMemory = deps.learnerMemory || learnerMemoryService;
    this.privateNotesByUser = new Map(); // Tenant-scoped offline fallback index
    this.localEmbedFallback = new LocalHashEmbeddingProvider();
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

  async _embedQuerySafe(text) {
    try {
      return await this.embeddingProvider.embedQuery(text);
    } catch {
      return this.localEmbedFallback.embedQuery(text);
    }
  }

  _searchPrivateMemoryNotes({ userId, queryVector, topK = 3 }) {
    if (!userId || userId === 'anonymous') return [];
    const userDocs = this.privateNotesByUser.get(userId) || [];
    if (userDocs.length === 0) return [];

    const scored = [];
    for (const doc of userDocs) {
      for (const ch of doc.chunks) {
        const sim = cosineSimilarity(queryVector, ch.embedding);
        if (sim > 0.1) {
          scored.push({
            rank: 0,
            id: ch.id,
            chunkKey: ch.chunkKey,
            citationId: `note:${doc.externalId}:${ch.chunkKey}`,
            documentId: doc.id,
            title: doc.title,
            heading: ch.metadata?.heading || doc.title,
            docType: doc.docType,
            chunkType: ch.chunkType,
            language: doc.language,
            visibility: 'private',
            ownerUserId: userId,
            topics: doc.topics || [],
            content: ch.content,
            parentContent: ch.parentContent || null,
            finalScore: Number((sim + 0.08).toFixed(4)),
            metadata: ch.metadata || {},
          });
        }
      }
    }
    return scored.sort((a, b) => b.finalScore - a.finalScore).slice(0, topK);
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
    imageAttachment = null,
    traceId = `trace-${Date.now()}`,
    onEvent = null,
  }) {
    const start = Date.now();
    metricsService.inc('requestsTotal');
    const adapterLang = getLanguageAdapter(language).id;
    const hasImage = Boolean(imageAttachment?.dataBase64);
    if (hasImage) metricsService.inc('visionRequests');

    // Semantic cache eligibility: conceptual / repeatable queries without code mutations or images
    const cacheEligible =
      !submittedCode?.trim() &&
      !executeCode &&
      !hasImage &&
      !problemKey &&
      evaluateInputGuardrail({ query: question }).allowed;
    const noteCountForScope = (this.privateNotesByUser.get(userId) || []).length;
    const semanticScopeKey = `u:${userId}:lang:${adapterLang}:hint:${Boolean(hintMode)}:rev:${Boolean(revealSolution)}:ret:${retrievalMode}:n:${noteCountForScope}`;

    let queryVectorForCache = null;
    if (cacheEligible) {
      queryVectorForCache = await this._embedQuerySafe(question);
      const semHit = await cacheService.getSemantic({
        queryVector: queryVectorForCache,
        scopeKey: semanticScopeKey,
        minSimilarity: config.semanticCacheSimilarityThreshold,
      });
      if (semHit?.value) {
        metricsService.inc('semanticCacheHits');
        if (typeof onEvent === 'function') {
          onEvent({
            type: 'node_complete',
            traceId,
            node: 'semanticCache',
            hit: true,
            similarity: semHit.similarity,
            source: semHit.source,
          });
          if (semHit.value.answer) {
            onEvent({ type: 'token', traceId, delta: semHit.value.answer });
          }
        }
        return {
          ...semHit.value,
          traceId,
          threadId,
          cacheHit: 'semantic',
          cacheSimilarity: semHit.similarity,
          cacheSource: semHit.source,
          durationMs: Date.now() - start,
        };
      }
    }

    const latestCkpt = await this.checkpointer.loadLatestCheckpoint(threadId);
    const conversationSummary = latestCkpt?.state_payload?.summary || '';
    const learnerProfile = await this.learnerMemory.getLearnerProfile(userId);
    const queryVecForPrivate = queryVectorForCache || (await this._embedQuerySafe(question));
    const privateNoteCandidates = this._searchPrivateMemoryNotes({
      userId,
      queryVector: queryVecForPrivate,
      topK: 3,
    });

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
      language: adapterLang,
      hintMode: Boolean(hintMode),
      revealSolution: Boolean(revealSolution),
      executeCode: Boolean(executeCode),
      problemKey,
      filters: {
        userId,
        ...filters,
      },
      retrievalMode,
      threadId,
      userId,
      traceId,
      conversationSummary,
      learnerProfileText: learnerProfile.summaryText || '',
      privateNoteCandidates,
      imageAttachment,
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
        hasImage,
        guardrailReport: result.guardrailReport || null,
        citationsCount: (result.citations || []).length,
      },
    });

    // Update long-term learner memory & bug pattern history for authenticated users
    if (status === 'SUCCESS' && userId && userId !== 'anonymous') {
      const candidateTopics = [
        ...(Array.isArray(result.queryPlan?.topics) ? result.queryPlan.topics : []),
        ...(Array.isArray(result.visionExtraction?.suggestedTopics) ? result.visionExtraction.suggestedTopics : []),
        ...(Array.isArray(result.problemSolution?.recognizedPatterns) ? result.problemSolution.recognizedPatterns : []),
      ];
      if (candidateTopics.length === 0 && Array.isArray(result.retrievedChunks)) {
        for (const chunk of result.retrievedChunks) {
          if (Array.isArray(chunk.topics)) candidateTopics.push(...chunk.topics);
        }
      }
      if (candidateTopics.length === 0) {
        const lowerQ = String(question || '').toLowerCase();
        const kwMap = [
          ['dynamic-programming', /\b(dp|knapsack|dynamic programming|memoization)\b/],
          ['graphs', /\b(graph|bfs|dfs|dijkstra|bellman|topological|shortest path)\b/],
          ['trees', /\b(tree|bst|binary tree|fenwick|segment tree|trie)\b/],
          ['binary-search', /\b(binary search|lower_bound|upper_bound)\b/],
          ['sorting', /\b(quicksort|mergesort|sort|heap)\b/],
          ['hashing', /\b(hash|two sum|hashmap)\b/],
        ];
        for (const [topicName, rx] of kwMap) {
          if (rx.test(lowerQ)) candidateTopics.push(topicName);
        }
      }
      const detectedTopics = candidateTopics.length > 0 ? candidateTopics : ['general-dsa'];
      const bugClasses = classifyBugPatterns(
        result.codeAnalysis?.logicalBugs || [],
        submittedCode,
        result.validationResult?.notes || []
      );
      const execStatus = result.validationResult?.executionStatus;
      const solved = execStatus === 'failed' || bugClasses.length > 0 ? false : true;
      await this.learnerMemory.recordInteraction({
        userId,
        topics: detectedTopics,
        solved,
        bugClasses,
      });
    }

    const responsePayload = {
      traceId,
      threadId,
      answer: result.finalAnswer,
      intent: result.intentClassification?.intent || 'CONCEPTUAL_DSA',
      nextRoute: result.intentClassification?.intent || 'CONCEPTUAL_DSA',
      guardrailReport: result.guardrailReport || { allowed: true, flags: [] },
      visionExtraction: result.visionExtraction || null,
      queryPlan: result.queryPlan,
      problemSolution: result.problemSolution,
      codeAnalysis: result.codeAnalysis,
      validationResult: result.validationResult,
      citations: result.citations || [],
      retrievedChunks: result.retrievedChunks || [],
      retrievedContext: result.retrievedContext || '',
      agentTrace: result.agentTrace || [],
      cumulativeTokens: result.cumulativeTokens || 0,
      cacheHit: null,
      durationMs,
      history: result.history || [],
    };

    if (cacheEligible && status === 'SUCCESS' && responsePayload.answer && queryVectorForCache) {
      await cacheService.setSemantic({
        queryText: question,
        queryVector: queryVectorForCache,
        scopeKey: semanticScopeKey,
        value: responsePayload,
      });
    }

    return responsePayload;
  }

  async queryKnowledgeBase({ query, topK = 6, filters = {}, mode = 'hybrid', userId = 'anonymous', traceId = `ret-${Date.now()}` }) {
    const start = Date.now();
    metricsService.inc('retrievalCalls');

    const effectiveFilters = { userId, ...filters };
    const cacheKey = `rag:${mode}:${topK}:${sha256(query + JSON.stringify(effectiveFilters))}`;
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      metricsService.inc('exactCacheHits');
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

    let matches = [];
    try {
      matches = await this.vectorStore.hybridSearch(query, queryVector, {
        mode,
        finalTopK: Number(topK),
        filters: effectiveFilters,
      });
    } catch (err) {
      const privFallback = this._searchPrivateMemoryNotes({
        userId,
        queryVector: queryVector || (await this._embedQuerySafe(query)),
        topK: Number(topK),
      });
      if (privFallback.length > 0) {
        matches = privFallback;
      } else {
        throw err;
      }
    }

    metricsService.observe('retrieval', Date.now() - start);
    const payload = { query, mode, matches, traceId, cached: false };
    await cacheService.set(cacheKey, payload, 180);
    return payload;
  }

  async uploadPersonalNote({
    userId,
    title = '',
    fileName = 'note.md',
    contentText = '',
    contentBase64 = '',
    language = 'agnostic',
    topics = [],
    traceId = `note-${Date.now()}`,
  }) {
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Authentication required to upload personal study notes.'), { statusCode: 401 });
    }

    const safeFileName = String(fileName || 'note.md').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const ext = safeFileName.split('.').pop()?.toLowerCase() || 'md';
    let extractedText = String(contentText || '');
    let pages = null;

    if (!extractedText.trim() && contentBase64) {
      const buf = Buffer.from(contentBase64, 'base64');
      if (ext === 'pdf') {
        const pdfParse = (await import('pdf-parse')).default;
        const parsed = await pdfParse(buf);
        extractedText = parsed.text || '';
        pages = [{ pageNumber: 1, text: extractedText }];
      } else {
        extractedText = buf.toString('utf8');
      }
    }

    const cleanText = redactPII(extractedText).trim();
    if (!cleanText) {
      throw Object.assign(new Error('Uploaded note contains no readable text content.'), { statusCode: 400 });
    }

    const codeExtToLang = { cpp: 'cpp', cc: 'cpp', h: 'cpp', py: 'python', java: 'java', js: 'javascript', ts: 'javascript' };
    const inferredLang = codeExtToLang[ext] || language || 'agnostic';
    const isCode = Boolean(codeExtToLang[ext]);
    const externalId = `note-${userId}-${sha256(`${safeFileName}:${cleanText.slice(0, 200)}`).slice(0, 12)}`;
    const contentHash = sha256(cleanText);
    const docTitle = title.trim() || safeFileName;

    const chunkResult = isCode
      ? chunkCodeDocument({
          documentKey: `private:${externalId}`,
          code: cleanText,
          language: inferredLang,
          title: docTitle,
        })
      : chunkStructuredDocument({
          documentKey: `private:${externalId}`,
          pages,
          rawText: cleanText,
          docType: ext === 'pdf' ? 'textbook' : 'note',
        });

    const texts = chunkResult.childChunks.map((c) => c.content);
    let vectors = [];
    let embMeta = this.embeddingProvider.getMetadata();
    try {
      vectors = texts.length > 0 ? await this.embeddingProvider.embedDocuments(texts) : [];
    } catch {
      vectors = await this.localEmbedFallback.embedDocuments(texts);
      embMeta = this.localEmbedFallback.getMetadata();
    }

    const enrichedChunks = chunkResult.childChunks.map((chunk, idx) => ({
      ...chunk,
      embeddingModel: embMeta.modelName,
      embeddingModelVersion: embMeta.modelVersion,
      embedding: vectors[idx],
    }));

    let documentId = externalId;
    let persisted = 'memory';
    try {
      const sourceRow = await this.vectorStore.ensureSource({
        sourceKey: `user-notes-${userId}`,
        name: `Personal Notes (${userId})`,
        sourceType: isCode ? 'markdown' : ext === 'pdf' ? 'pdf' : 'markdown',
        connectorType: 'upload',
        uri: `private://users/${userId}/${safeFileName}`,
        license: 'private-user-note',
        attribution: docTitle,
      });

      const upsertRes = await this.vectorStore.upsertDocumentWithChunks({
        sourceId: sourceRow.id,
        externalId,
        title: docTitle,
        docType: isCode ? 'code' : 'note',
        contentHash,
        language: inferredLang,
        topics: topics.length > 0 ? topics : ['personal-notes'],
        ownerUserId: userId,
        visibility: 'private',
        metadata: { fileName: safeFileName, uploadedBy: userId },
        parentSections: chunkResult.parentSections,
        chunks: enrichedChunks,
      });
      documentId = upsertRes.documentId;
      persisted = 'pgvector';
    } catch {
      // Keep cleanly in tenant-scoped in-memory store when DB is offline
    }

    const parentMap = new Map((chunkResult.parentSections || []).map((s) => [s.sectionKey, s.content]));
    const memDoc = {
      id: String(documentId),
      externalId,
      title: docTitle,
      docType: isCode ? 'code' : 'note',
      language: inferredLang,
      topics: topics.length > 0 ? topics : ['personal-notes'],
      visibility: 'private',
      ownerUserId: userId,
      chunkCount: enrichedChunks.length,
      createdAt: new Date().toISOString(),
      chunks: enrichedChunks.map((c) => ({
        ...c,
        id: `${documentId}:${c.chunkKey}`,
        parentContent: c.parentSectionKey ? parentMap.get(c.parentSectionKey) || null : null,
      })),
    };

    const existing = (this.privateNotesByUser.get(userId) || []).filter((d) => d.externalId !== externalId);
    existing.unshift(memDoc);
    this.privateNotesByUser.set(userId, existing);
    metricsService.inc('privateNotesIndexed');

    return {
      note: {
        id: memDoc.id,
        externalId,
        title: docTitle,
        docType: memDoc.docType,
        language: inferredLang,
        topics: memDoc.topics,
        visibility: 'private',
        chunkCount: memDoc.chunkCount,
        createdAt: memDoc.createdAt,
      },
      persisted,
      traceId,
    };
  }

  async listPersonalNotes(userId) {
    if (!userId || userId === 'anonymous') return [];
    const memNotes = (this.privateNotesByUser.get(userId) || []).map((d) => ({
      id: d.id,
      externalId: d.externalId,
      title: d.title,
      docType: d.docType,
      language: d.language,
      topics: d.topics,
      visibility: d.visibility,
      chunkCount: d.chunkCount,
      createdAt: d.createdAt,
    }));
    try {
      const dbNotes = await this.vectorStore.listUserNotes(userId);
      const seen = new Set(dbNotes.map((n) => n.id));
      return [...dbNotes, ...memNotes.filter((m) => !seen.has(m.id))];
    } catch {
      return memNotes;
    }
  }

  async deletePersonalNote({ documentId, userId }) {
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Authentication required.'), { statusCode: 401 });
    }
    const prev = this.privateNotesByUser.get(userId) || [];
    const filtered = prev.filter((n) => n.id !== documentId && n.externalId !== documentId);
    const removedMem = filtered.length !== prev.length;
    this.privateNotesByUser.set(userId, filtered);

    try {
      const dbRes = await this.vectorStore.deleteUserNote({ documentId, userId });
      return { deleted: dbRes.deleted || removedMem };
    } catch {
      return { deleted: removedMem };
    }
  }

  async getLearnerMemory(userId) {
    return this.learnerMemory.getLearnerProfile(userId);
  }

  async submitLearnerReview({ userId, topic, quality }) {
    return this.learnerMemory.submitSpacedReview({ userId, topic, quality });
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
