import config from '../config/index.js';
import { query as pgQuery, checkDatabaseHealth } from '../db/pool.js';
import { createVectorStore, sha256 } from '../db/vectorStore.js';
import { createEmbeddingProvider, LocalHashEmbeddingProvider } from '../ingestion/embeddings/embeddingProvider.js';
import { createJobQueue } from '../ingestion/queue/jobQueue.js';
import { runIngestionForSource } from '../ingestion/pipeline.js';
import { chunkStructuredDocument } from '../ingestion/chunkers/structureChunker.js';
import { chunkCodeDocument } from '../ingestion/chunkers/codeChunker.js';
import { GitHubRepoConnector } from '../ingestion/connectors/githubConnector.js';
import { redactPII } from '../core/utils/piiRedactor.js';
import { createMultiAgentSwarm } from '../core/multiAgentGraph.js';
import { defaultCheckpointer } from '../core/pgCheckpointer.js';
import { defaultLlmHarness } from '../prompts/llmHarness.js';
import { getPromptTemplate } from '../prompts/templates/index.js';
import { wrapUntrustedBlock, neutralizePromptInjection } from '../prompts/contextBuilder.js';
import { evaluateInputGuardrail, scrubSensitiveOutput } from '../prompts/guardrails.js';
import { CodeAnalysisSchema, ProblemSolutionSchema, MicroQuizSchema, EditorialSliceSchema } from '../prompts/schemas.js';
import { executeInSandbox } from '../execution/sandboxRunner.js';
import { logger } from '../core/utils/logger.js';
import { createCoachGraph } from '../core/coachGraph.js';
import { createBriefingGraph } from '../core/briefingGraph.js';
import { runCompanyAdvisor } from '../core/companyAdvisorGraph.js';
import { planForUser } from '../backend/middleware/entitlements.js';
import { companyService } from './companyService.js';
import { gamificationService, XP_VALUES } from './gamificationService.js';
import { assessCoverage, topicName } from '../core/grounding.js';
import {
  attemptOutcome,
  buildAttemptText,
  codeExcerpt,
  relateAttempt,
  lessonIdea,
  PastMistakeSchema,
  pickRevisionTopics,
  buildRevisionCards,
  RevisionTopicSchema,
  bugWords,
} from '../core/mistakeMemory.js';
import { getLanguageAdapter, ALLOWED_LANGUAGES } from '../execution/languages.js';
import { cacheService, cosineSimilarity } from './cacheService.js';
import { metricsService } from './metricsService.js';
import { learnerMemoryService, classifyBugPatterns } from './learnerMemoryService.js';
import { matchCuratedTemplates } from './templateLibrary.js';
import { BoundedMap } from '../core/utils/boundedMap.js';

function inferStaticComplexityFallback(codeText = '') {
  const src = String(codeText || '');
  const lines = src.split(/\r?\n/).map((l) => l.trim());
  const loopLines = lines.filter((l) => /^(for|while)\b/.test(l) || /\b(for|while)\s*\(/.test(l));
  const usesMapOrSet = /\b(dict|set|Map|Set|unordered_map|unordered_set|HashMap|HashSet|seen\s*=\s*\{\})/i.test(src);
  const usesDpArray = /\bdp\s*[\[=]/.test(src);
  const isSorted = /\.sort\(|sorted\(|Arrays\.sort|std::sort/.test(src);

  let timeComplexity = 'O(1) estimated static bound';
  if (loopLines.length >= 2 && /\b(for|while)\b[\s\S]*\n\s+\b(for|while)\b/.test(src)) {
    timeComplexity = 'O(N^2) estimated nested loop complexity';
  } else if (isSorted) {
    timeComplexity = 'O(N log N) estimated sorting complexity';
  } else if (loopLines.length >= 1) {
    timeComplexity = usesMapOrSet ? 'O(N) expected linear hash-assisted scan' : 'O(N) estimated linear scan';
  }

  let spaceComplexity = 'O(1) auxiliary space';
  if (usesMapOrSet || usesDpArray) {
    spaceComplexity = 'O(N) auxiliary hash/DP storage';
  }

  return {
    logicalBugs: [],
    timeComplexity,
    spaceComplexity,
    edgeCases: [
      'Empty input or single-element boundary',
      'Duplicate values or negative numbers',
    ],
    optimizationTips: usesMapOrSet
      ? ['Hash lookup avoids quadratic nested loops; check memory trade-off for huge inputs.']
      : ['Consider hash-based lookup or two pointers if nested loops appear.'],
    correctedCode: '',
  };
}

/** Requests without a thread id get a personal default thread instead of one id shared by everyone. */
export function resolveThreadId(threadId, userId = 'anonymous') {
  return threadId && threadId !== 'default-thread' ? threadId : `default-${userId || 'anonymous'}`;
}

export class DsaApplicationService {
  constructor(deps = {}) {
    this.vectorStore = deps.vectorStore || createVectorStore();
    this.embeddingProvider = deps.embeddingProvider || createEmbeddingProvider();
    this.llmHarness = deps.llmHarness || defaultLlmHarness;
    this.checkpointer = deps.checkpointer || defaultCheckpointer;
    this.jobQueue = deps.jobQueue || createJobQueue();
    this.learnerMemory = deps.learnerMemory || learnerMemoryService;
    // Tenant-scoped offline fallback index: at most 500 users x 100 notes held in memory.
    this.privateNotesByUser = new BoundedMap({ maxEntries: 500 });
    this.localEmbedFallback = new LocalHashEmbeddingProvider();
    // Bumped whenever a learner's private library or memory changes; part of the brief cache key.
    this.libraryVersionByUser = new BoundedMap({ maxEntries: 2000 });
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

  _searchPrivateMemoryNotes({ userId, queryVector, topK = 3, docType = null }) {
    if (!userId || userId === 'anonymous') return [];
    const userDocs = this.privateNotesByUser.get(userId) || [];
    if (userDocs.length === 0) return [];

    const scored = [];
    for (const doc of userDocs) {
      // Same rule as the database search: recorded attempts only when asked for.
      if (docType ? doc.docType !== docType : doc.docType === 'attempt') continue;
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
    user = null,
    traceId = `trace-${Date.now()}`,
    onEvent = null,
  }) {
    const start = Date.now();
    metricsService.inc('requestsTotal');
    const tierPlan = planForUser(user || { id: userId, role: 'user', planTier: 'free' });
    threadId = resolveThreadId(threadId, userId);
    // Check thread ownership before any cache lookup or paid model call.
    await this.checkpointer.assertThreadAccess?.({ conversationId: threadId, userId });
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
    const semanticScopeKey = `u:${userId}:plan:${tierPlan.id}:lang:${adapterLang}:hint:${Boolean(hintMode)}:rev:${Boolean(revealSolution)}:ret:${retrievalMode}:n:${noteCountForScope}`;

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

    const latestCkpt = await this.checkpointer.loadLatestCheckpoint(threadId, '', userId);
    const conversationSummary = latestCkpt?.state_payload?.summary || '';
    const learnerProfile = await this.learnerMemory.getLearnerProfile(userId);
    const queryVecForPrivate = queryVectorForCache || (await this._embedQuerySafe(question));
    const privateNoteCandidates = this._searchPrivateMemoryNotes({
      userId,
      queryVector: queryVecForPrivate,
      topK: 3,
    });

    const tieredLlm = typeof this.llmHarness?.forTier === 'function'
      ? this.llmHarness.forTier(tierPlan.model)
      : this.llmHarness;
    const swarm = createMultiAgentSwarm({
      llmHarness: tieredLlm,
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
      // The authenticated userId is applied last so client filters can never override it.
      filters: {
        ...filters,
        userId,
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
      planTier: tierPlan.id,
      modelLabel: tierPlan.model.label,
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

    // Cache only complete answers the model wrote: a rule-based fallback (model busy, quota used up) or a
    // cut-off answer would otherwise be served to everyone asking a similar question until the entry expires.
    if (cacheEligible && status === 'SUCCESS' && result.answerSource === 'model' && responsePayload.answer && queryVectorForCache) {
      await cacheService.setSemantic({
        queryText: question,
        queryVector: queryVectorForCache,
        scopeKey: semanticScopeKey,
        value: responsePayload,
      });
    }

    return responsePayload;
  }

  /**
   * Hybrid search over the textbook and the caller's own library. With focusTopics, more textbook passages
   * are considered and only those that name one of the topics are kept (core/grounding.js); the result then
   * says whether the textbook covers the topic at all (coverage: covered | not_covered | unknown).
   */
  async queryKnowledgeBase({ query, topK = 6, filters = {}, mode = 'hybrid', userId = 'anonymous', focusTopics = [], traceId = `ret-${Date.now()}` }) {
    const start = Date.now();
    metricsService.inc('retrievalCalls');

    // The authenticated userId is applied last so client filters can never override it.
    const effectiveFilters = { ...filters, userId };
    // The library version makes a learner's new note, lesson or solution searchable at once, not after the cache expires.
    const libraryVersion = this.libraryVersionByUser.get(userId) || 0;
    const focus = (focusTopics || []).map(String).filter(Boolean).slice(0, 8);
    const cacheKey = `rag:${mode}:${topK}:${sha256(query + JSON.stringify(effectiveFilters) + `|v${libraryVersion}|f${focus.join(',')}`)}`;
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
        filters: effectiveFilters,
        ...(focus.length > 0
          ? { finalTopK: Math.max(Number(topK) * 3, 12), maxPerDocument: 12, candidateLimit: 36 }
          : { finalTopK: Number(topK) }),
      });
    } catch (err) {
      const privFallback = this._searchPrivateMemoryNotes({
        userId,
        queryVector: queryVector || (await this._embedQuerySafe(query)),
        topK: Number(topK),
        docType: effectiveFilters.docType || null,
      });
      if (privFallback.length > 0) {
        matches = privFallback;
      } else {
        throw err;
      }
    }

    let coverage = null;
    let droppedOffTopic = 0;
    if (focus.length > 0) {
      const gate = assessCoverage(matches, { topics: focus });
      coverage = gate.coverage;
      droppedOffTopic = gate.dropped.length;
      matches = gate.kept.slice(0, Number(topK));
      if (droppedOffTopic > 0) metricsService.inc('offTopicPassagesDropped', droppedOffTopic);
    }

    metricsService.observe('retrieval', Date.now() - start);
    const payload = { query, mode, matches, traceId, cached: false, ...(coverage ? { coverage, droppedOffTopic } : {}) };
    await cacheService.set(cacheKey, payload, 180);
    return payload;
  }

  async _indexPrivateDocument({
    userId,
    sourceKey,
    sourceName,
    sourceType = 'markdown',
    connectorType = 'upload',
    uri,
    externalId,
    title,
    docType = 'note',
    language = 'agnostic',
    topics = ['personal-notes'],
    sourceUrl = null,
    rawText,
    pages = null,
    metadata = {},
  }) {
    const cleanText = redactPII(String(rawText || '')).trim();
    if (!cleanText) {
      throw Object.assign(new Error('Document contains no readable text content.'), { statusCode: 400 });
    }
    const contentHash = sha256(cleanText);
    const isCode = docType === 'code' || docType === 'submission';

    const chunkResult = isCode
      ? chunkCodeDocument({
          documentKey: `private:${externalId}`,
          code: cleanText,
          language,
          title,
        })
      : chunkStructuredDocument({
          documentKey: `private:${externalId}`,
          pages,
          rawText: cleanText,
          docType,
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
        sourceKey,
        name: sourceName,
        sourceType,
        connectorType,
        uri,
        license: 'private-user-note',
        attribution: title,
      });

      const upsertRes = await this.vectorStore.upsertDocumentWithChunks({
        sourceId: sourceRow.id,
        externalId,
        title,
        docType,
        contentHash,
        language,
        topics,
        sourceUrl,
        ownerUserId: userId,
        visibility: 'private',
        metadata,
        parentSections: chunkResult.parentSections,
        chunks: enrichedChunks,
      });
      documentId = upsertRes.documentId;
      persisted = 'pgvector';
    } catch {
      // Offline in-memory fallback
    }

    const parentMap = new Map((chunkResult.parentSections || []).map((s) => [s.sectionKey, s.content]));
    const memDoc = {
      id: String(documentId),
      externalId,
      title,
      docType,
      language,
      topics,
      sourceUrl,
      visibility: 'private',
      ownerUserId: userId,
      metadata,
      rawText: cleanText,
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
    this.privateNotesByUser.set(userId, existing.slice(0, 100));
    this._touchLibrary(userId);
    metricsService.inc('privateNotesIndexed');

    return {
      note: {
        id: memDoc.id,
        externalId,
        title,
        docType,
        language,
        topics,
        sourceUrl,
        visibility: 'private',
        chunkCount: memDoc.chunkCount,
        createdAt: memDoc.createdAt,
      },
      persisted,
    };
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
    const allowedNoteExts = new Set(['md', 'markdown', 'txt', 'pdf', 'cpp', 'cc', 'cxx', 'hpp', 'h', 'py', 'java', 'js', 'mjs', 'ts']);
    if (!allowedNoteExts.has(ext)) {
      throw Object.assign(
        new Error(`Unsupported file extension '.${ext}'. Allowed: ${Array.from(allowedNoteExts).join(', ')}`),
        { statusCode: 400 }
      );
    }
    let extractedText = String(contentText || '');
    let pages = null;

    if (!extractedText.trim() && contentBase64) {
      let buf;
      try {
        buf = Buffer.from(contentBase64, 'base64');
      } catch {
        throw Object.assign(new Error('Invalid base64 payload.'), { statusCode: 400 });
      }
      if (ext === 'pdf') {
        try {
          const pdfParse = (await import('pdf-parse')).default;
          const parsed = await pdfParse(buf);
          extractedText = parsed.text || '';
          pages = [{ pageNumber: 1, text: extractedText }];
        } catch {
          throw Object.assign(new Error('Invalid or corrupted PDF file.'), { statusCode: 400 });
        }
      } else {
        extractedText = buf.toString('utf8');
      }
    }

    const codeExtToLang = { cpp: 'cpp', cc: 'cpp', h: 'cpp', py: 'python', java: 'java', js: 'javascript', ts: 'javascript' };
    const inferredLang = codeExtToLang[ext] || language || 'agnostic';
    const isCode = Boolean(codeExtToLang[ext]);
    const externalId = `note-${userId}-${sha256(`${safeFileName}:${extractedText.slice(0, 200)}`).slice(0, 12)}`;
    const docTitle = title.trim() || safeFileName;

    const res = await this._indexPrivateDocument({
      userId,
      sourceKey: `user-notes-${userId}`,
      sourceName: `Personal Notes (${userId})`,
      sourceType: isCode ? 'markdown' : ext === 'pdf' ? 'pdf' : 'markdown',
      connectorType: 'upload',
      uri: `private://users/${userId}/${safeFileName}`,
      externalId,
      title: docTitle,
      docType: isCode ? 'code' : 'note',
      language: inferredLang,
      topics: topics.length > 0 ? topics : ['personal-notes'],
      rawText: extractedText,
      pages,
      metadata: { fileName: safeFileName, uploadedBy: userId },
    });
    return { ...res, traceId };
  }

  /**
   * 1. Past-Submissions Memory RAG: indexes solved/corrected code + key insight per user.
   */
  async saveSubmissionMemory({
    userId,
    problemKey = 'custom',
    title = '',
    language = 'python',
    code = '',
    takeaway = '',
    topics = [],
    executionStatus = 'manual_save',
    traceId = `sub-${Date.now()}`,
  }) {
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Authentication required to save past submissions.'), { statusCode: 401 });
    }
    const cleanCode = String(code || '').trim();
    if (!cleanCode) {
      throw Object.assign(new Error('Submission code is required.'), { statusCode: 400 });
    }
    const adapterLang = getLanguageAdapter(language).id;
    const labelTitle = title.trim() || problemKey || 'DSA Solution';
    const fullText = [
      `// Past Solved Submission: ${labelTitle} (${problemKey}) [${adapterLang}]`,
      `// Status: ${executionStatus}${takeaway ? ` | Takeaway: ${takeaway}` : ''}`,
      cleanCode,
    ].join('\n');

    const externalId = `sub-${userId}-${String(problemKey || 'custom').slice(0, 40)}-${adapterLang}`;
    const res = await this._indexPrivateDocument({
      userId,
      sourceKey: `user-submissions-${userId}`,
      sourceName: `Past Submissions (${userId})`,
      sourceType: 'markdown',
      connectorType: 'submission',
      uri: `private://submissions/${userId}/${problemKey}/${adapterLang}`,
      externalId,
      title: `Solved: ${labelTitle} (${adapterLang})`,
      docType: 'submission',
      language: adapterLang,
      topics: topics?.length ? topics : ['submission'],
      rawText: fullText,
      metadata: { problemKey, executionStatus, takeaway },
    });
    return { ...res, traceId };
  }

  /**
   * 7. GitHub Solution Repo Connector ("Chat with My DSA Repo"): indexes public GitHub DSA files privately for user.
   */
  async syncGitHubRepoNotes({ userId, repoUrl, branch = '', limit = 8, fetchFn = null, traceId = `gh-${Date.now()}` }) {
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Authentication required to sync a GitHub repository.'), { statusCode: 401 });
    }
    const connector = new GitHubRepoConnector(
      { uri: repoUrl, branch, limit },
      fetchFn ? { fetchFn } : {}
    );
    const docs = await connector.fetchDocuments();
    const indexed = [];
    for (const d of docs) {
      const res = await this._indexPrivateDocument({
        userId,
        sourceKey: `user-github-${userId}`,
        sourceName: `GitHub Repo (${userId})`,
        sourceType: 'github',
        connectorType: 'github',
        uri: d.sourceUrl || repoUrl,
        externalId: d.externalId,
        title: d.title,
        docType: d.docType,
        language: d.language,
        topics: d.topics,
        sourceUrl: d.sourceUrl,
        rawText: d.rawText,
        metadata: d.metadata,
      });
      indexed.push(res.note);
    }
    return { syncedCount: indexed.length, notes: indexed, traceId };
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
    this._touchLibrary(userId);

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

    const boundedLimit = Math.max(1, Math.min(100, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 20));
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await pgQuery(
      `SELECT problem_key, title, source_platform, source_url, difficulty, rating, topics, statement, constraints_text, hints, test_cases
       FROM dsa_problems
       ${whereSql}
       ORDER BY rating ASC NULLS LAST, title ASC
       LIMIT $${idx}`,
      [...params, boundedLimit]
    );
    return res.rows;
  }

  /**
   * 2. "Problems Like This" Similarity Recommender with difficulty progression ordering.
   */
  /** Stores embeddings for a few problems that lack one, in the background (one run at a time). */
  _scheduleEmbeddingBackfill(batchSize = 5) {
    if (this.embeddingBackfill) return;
    this.embeddingBackfill = new Promise((resolve) => setImmediate(resolve))
      .then(async () => {
        const missing = await pgQuery(
          'SELECT problem_key, title, topics, statement FROM dsa_problems WHERE statement_embedding IS NULL ORDER BY created_at DESC LIMIT $1',
          [batchSize]
        );
        for (const p of missing.rows) {
          const vec = await this._embedQuerySafe(`${p.title} ${(p.topics || []).join(' ')} ${p.statement || ''}`);
          await pgQuery('UPDATE dsa_problems SET statement_embedding = $2::vector WHERE problem_key = $1', [
            p.problem_key,
            `[${vec.join(',')}]`,
          ]);
        }
      })
      .catch((err) => logger.warn({ event: 'problem_embedding_backfill_failed', error: err.message }))
      .finally(() => {
        this.embeddingBackfill = null;
      });
  }

  async findSimilarProblems({ problemKey, targetStatement = '', topics = [], difficulty = 'medium', limit = 3 }) {
    const rankMap = { easy: 1, medium: 2, hard: 3 };
    const currentRank = rankMap[String(difficulty || 'medium').toLowerCase()] || 2;
    const queryText = `${targetStatement} ${(topics || []).join(' ')}`.trim() || problemKey;
    const queryVec = await this._embedQuerySafe(queryText);

    try {
      // Nearest problems by stored embedding (whole table, pgvector), plus problems that have no embedding
      // yet but share a topic. No embedding calls per candidate while the user waits.
      const res = await pgQuery(
        `(SELECT problem_key, title, source_platform, source_url, difficulty, topics,
                 1 - (statement_embedding <=> $2::vector) AS sem_sim
            FROM dsa_problems
           WHERE problem_key <> $1 AND statement_embedding IS NOT NULL
           ORDER BY statement_embedding <=> $2::vector
           LIMIT 20)
         UNION ALL
         (SELECT problem_key, title, source_platform, source_url, difficulty, topics, NULL AS sem_sim
            FROM dsa_problems
           WHERE problem_key <> $1 AND statement_embedding IS NULL AND topics ?| $3::text[]
           LIMIT 20)`,
        [problemKey, `[${queryVec.join(',')}]`, (topics || []).map(String)]
      );
      if (res.rows.some((r) => r.sem_sim === null)) this._scheduleEmbeddingBackfill();
      const scored = [];
      for (const p of res.rows || []) {
        const semSim = Number.isFinite(Number(p.sem_sim)) && p.sem_sim !== null ? Number(p.sem_sim) : 0;
        const sharedTopics = (p.topics || []).filter((t) => (topics || []).includes(t)).length;
        const pRank = rankMap[String(p.difficulty || 'medium').toLowerCase()] || 2;
        const stepUpBoost = pRank >= currentRank && pRank <= currentRank + 1 ? 0.06 : 0;
        const totalScore = semSim + sharedTopics * 0.08 + stepUpBoost;
        scored.push({
          problem_key: p.problem_key,
          title: p.title,
          difficulty: p.difficulty,
          source_platform: p.source_platform,
          source_url: p.source_url,
          topics: p.topics || [],
          similarity: Number(Math.min(0.99, totalScore).toFixed(3)),
          progression: pRank > currentRank ? 'step-up' : pRank === currentRank ? 'peer' : 'warm-up',
        });
      }
      return scored.sort((a, b) => b.similarity - a.similarity).slice(0, Number(limit));
    } catch {
      return [];
    }
  }

  /**
   * 4. Contextual Starter Templates ("Starter Snippets for This Problem"): searches RAG code chunks first + curated fallback.
   */
  async getStarterTemplates({ problemKey = '', query = '', topics = [], language = 'python', userId = 'anonymous', limit = 2 } = {}) {
    const adapterLang = getLanguageAdapter(language).id;
    const searchText = `${query} ${(topics || []).join(' ')} ${problemKey}`.trim() || 'algorithm template';
    const ragTemplates = [];

    try {
      const qVec = await this._embedQuerySafe(searchText);
      const privCode = this._searchPrivateMemoryNotes({ userId, queryVector: qVec, topK: 4 }).filter(
        (m) => (m.docType === 'code' || m.docType === 'submission') && (m.language === adapterLang || m.language === 'agnostic')
      );
      for (const hit of privCode) {
        ragTemplates.push({
          id: hit.citationId,
          title: hit.title,
          language: hit.language,
          source: hit.docType === 'submission' ? 'past-submission' : 'private-rag-code',
          code: hit.content,
        });
      }
      const ragRes = await this.queryKnowledgeBase({
        query: searchText,
        topK: 4,
        userId, // without this the search ran as anonymous and never saw the learner's own code
        filters: { docType: 'code', language: adapterLang },
      });
      for (const m of ragRes.matches || []) {
        if (!ragTemplates.some((t) => t.id === m.citationId)) {
          ragTemplates.push({
            id: m.citationId,
            title: m.title,
            language: m.language || adapterLang,
            source: 'rag-code-chunk',
            code: m.content,
          });
        }
      }
    } catch {
      // Non-fatal fallback to curated snippets
    }

    const curated = matchCuratedTemplates({ topics, query: searchText, language: adapterLang, limit });
    return [...ragTemplates.slice(0, limit), ...curated].slice(0, Math.max(limit, 3));
  }

  async getProblemContext({ problemKey, userId = 'anonymous', language = 'python' }) {
    const probRes = await pgQuery('SELECT * FROM dsa_problems WHERE problem_key = $1', [problemKey]);
    const problem = probRes.rows[0] || null;
    if (!problem) {
      throw Object.assign(new Error(`Problem not found: ${problemKey}`), { statusCode: 404 });
    }

    const searchText = `${problem.title} ${(problem.topics || []).join(' ')} ${problem.statement || ''}`.slice(0, 400);
    const [ragMatches, similarProblems, pastSubmissions, starterTemplates] = await Promise.all([
      this.queryKnowledgeBase({ query: searchText, topK: 4, userId }).then((r) => r.matches).catch(() => []),
      this.findSimilarProblems({
        problemKey: problem.problem_key,
        targetStatement: problem.statement || problem.title,
        topics: problem.topics || [],
        difficulty: problem.difficulty,
        limit: 3,
      }),
      userId && userId !== 'anonymous'
        ? this.queryKnowledgeBase({
            query: searchText,
            topK: 2,
            userId,
            filters: { userId, docType: 'submission' },
          })
            .then((r) => (r.matches || []).filter((m) => m.docType === 'submission' || m.citationId?.startsWith('note:sub-')))
            .catch(() => [])
        : Promise.resolve([]),
      this.getStarterTemplates({
        problemKey: problem.problem_key,
        query: searchText,
        topics: problem.topics || [],
        language,
        userId,
        limit: 2,
      }),
    ]);

    return { problem, relatedKnowledge: ragMatches, similarProblems, pastSubmissions, starterTemplates };
  }

  async analyzeCode({ codeOrDescription, language = 'python', traceId = `ana-${Date.now()}` }) {
    const guard = evaluateInputGuardrail({ query: codeOrDescription, submittedCode: codeOrDescription });
    if (!guard.allowed) {
      throw Object.assign(new Error(guard.safeMessage), { statusCode: 400 });
    }
    const adapter = getLanguageAdapter(language);
    const tpl = getPromptTemplate('code_analyzer');
    const staticFallback = inferStaticComplexityFallback(codeOrDescription);
    const res = await this.llmHarness.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [{ text: `Language: ${adapter.id}\n\n${wrapUntrustedBlock('code', codeOrDescription)}` }],
        },
      ],
      systemInstruction: tpl.system,
      schema: CodeAnalysisSchema,
      requiredFields: ['timeComplexity', 'spaceComplexity'],
      maxOutputTokens: 1000,
      traceId,
      fallbackValue: staticFallback,
    });
    const normalizedAnalysis = {
      ...res.data,
      timeComplexity: res.data.timeComplexity?.trim() || staticFallback.timeComplexity,
      spaceComplexity: res.data.spaceComplexity?.trim() || staticFallback.spaceComplexity,
      edgeCases: res.data.edgeCases?.length ? res.data.edgeCases : staticFallback.edgeCases,
    };
    return {
      language: adapter.id,
      analysis: normalizedAnalysis,
      tokens: res.tokens,
      model: res.model,
      traceId,
    };
  }

  /**
   * 3. RAG-Grounded Progressive Hints: retrieves relevant chunks from pgvector/notes even for new imported problems.
   */
  async generateProgressiveHints({ problemStatement = '', problemKey = null, hintLevel = 1, language = 'python', userId = 'anonymous', traceId = `hint-${Date.now()}` }) {
    if (problemStatement) {
      const guard = evaluateInputGuardrail({ query: problemStatement });
      if (!guard.allowed) {
        throw Object.assign(new Error(guard.safeMessage), { statusCode: 400 });
      }
    }

    let problemMeta = null;
    if (problemKey) {
      try {
        const probRes = await pgQuery('SELECT title, hints, topics, constraints_text, statement FROM dsa_problems WHERE problem_key = $1', [problemKey]);
        problemMeta = probRes.rows[0] || null;
      } catch {
        problemMeta = null;
      }
    }

    const searchQuery = [problemMeta?.title, ...(problemMeta?.topics || []), problemStatement].filter(Boolean).join(' ').slice(0, 350);
    let ragMatches = [];
    try {
      const rag = await this.queryKnowledgeBase({ query: searchQuery || 'algorithm optimization pattern', topK: 4, userId });
      ragMatches = rag.matches || [];
    } catch {
      ragMatches = [];
    }

    const citations = ragMatches.map((m) => ({
      citationId: m.citationId,
      title: m.title,
      heading: m.heading,
    }));

    if (problemMeta?.hints?.length) {
      const allHints = problemMeta.hints;
      const clamped = Math.max(1, Math.min(allHints.length, Number(hintLevel)));
      return {
        problemKey,
        title: problemMeta.title,
        hintLevel: clamped,
        totalHints: allHints.length,
        hints: allHints.slice(0, clamped),
        citations,
        source: citations.length > 0 ? 'curated-catalog+rag' : 'curated-catalog',
        traceId,
      };
    }

    const ragContext = ragMatches
      .map((m) => `[${m.citationId}] (${m.title})\n${wrapUntrustedBlock('retrieved_chunk', m.content)}`)
      .join('\n\n');

    const tpl = getPromptTemplate('problem_solver');
    const res = await this.llmHarness.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                `Generate 3 progressive RAG-grounded hints (do NOT give full code) for:`,
                wrapUntrustedBlock('problem', problemStatement || problemMeta?.statement || ''),
                `Language: ${language}`,
                ragContext ? `Retrieved Knowledge (cite inline as [ID]):\n${ragContext}` : '',
              ]
                .filter(Boolean)
                .join('\n\n'),
            },
          ],
        },
      ],
      systemInstruction: tpl.system,
      schema: ProblemSolutionSchema,
      requiredFields: ['progressiveHints'],
      maxOutputTokens: 800,
      traceId,
      fallbackValue: {
        recognizedPatterns: problemMeta?.topics || [],
        progressiveHints:
          ragMatches.length > 0
            ? ragMatches.slice(0, 3).map((m) => `Apply ${m.heading || m.title} [${m.citationId}]: ${String(m.content || '').slice(0, 140)}...`)
            : ['Identify the brute-force bottleneck first, then look for a sorted/hash/window invariant.'],
      },
    });

    const hints = res.data.progressiveHints || [];
    const clamped = Math.max(1, Math.min(hints.length || 1, Number(hintLevel)));
    return {
      problemKey,
      hintLevel: clamped,
      totalHints: hints.length,
      hints: hints.slice(0, clamped),
      recognizedPatterns: res.data.recognizedPatterns,
      citations,
      source: ragMatches.length > 0 ? 'rag-grounded' : 'llm-generated',
      traceId,
    };
  }

  /**
   * 6. RAG-Generated Micro-Quizzes & Bug-Hunt Drills driven by spaced repetition.
   */
  async generateMicroQuiz({ userId = 'anonymous', topic = '', traceId = `quiz-${Date.now()}` } = {}) {
    let targetTopic = String(topic || '').trim();
    if (!targetTopic && userId && userId !== 'anonymous') {
      const profile = await this.learnerMemory.getLearnerProfile(userId);
      targetTopic = profile.dueReviews?.[0]?.topic || profile.weakTopics?.[0]?.topic || '';
    }
    if (!targetTopic) targetTopic = 'Binary Search Tree complexity';

    const rag = await this.queryKnowledgeBase({ query: targetTopic, topK: 4, userId }).catch(() => ({ matches: [] }));
    const matches = rag.matches || [];
    const topMatch = matches[0];
    const citeIds = matches.slice(0, 3).map((m) => m.citationId);

    const deterministicFallback = {
      topic: targetTopic,
      questionType: 'conceptual_mcq',
      prompt: topMatch
        ? `Based on ${topMatch.heading || topMatch.title}, which statement best describes the key invariant or complexity for ${targetTopic}?`
        : `Which complexity / invariant practice prevents silent failures in ${targetTopic}?`,
      codeSnippet: '',
      options: [
        topMatch ? String(topMatch.content || '').slice(0, 110) : 'Validate empty input, integer overflow bounds, and loop termination.',
        'Always sort the input twice in O(N^2 log N) before scanning.',
        'Ignore base cases since dynamic memory scales automatically.',
        'Use unbounded recursion without a visited set on cyclic graphs.',
      ],
      correctIndex: 0,
      explanation: topMatch
        ? `Grounded in [${topMatch.citationId}]: ${String(topMatch.content || '').slice(0, 220)}`
        : 'Checking boundary constraints, visited sets, and complexity prevents TLE and edge-case WA.',
      citationIds: citeIds,
    };

    const tpl = getPromptTemplate('micro_quiz_generator');
    const contextText = matches
      .map((m) => `[${m.citationId}] (${m.title})\n${wrapUntrustedBlock('retrieved_chunk', m.content)}`)
      .join('\n\n');

    const res = await this.llmHarness.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Topic: ${targetTopic}\n\nRetrieved Context:\n${contextText || 'General DSA principles'}`,
            },
          ],
        },
      ],
      systemInstruction: tpl.system,
      schema: MicroQuizSchema,
      maxOutputTokens: 650,
      traceId,
      fallbackValue: deterministicFallback,
    });

    return { quiz: res.data, citations: matches.slice(0, 3), traceId };
  }

  /**
   * 8. Anti-Spoiler Editorial-Slice RAG: retrieves only the missing lemma matching user's code.
   */
  async sliceEditorialHint({ problemKey = null, code = '', language = 'python', editorialText = '', traceId = `ed-${Date.now()}` }) {
    const cleanEditorial = redactPII(String(editorialText || '')).trim();
    if (!cleanEditorial) {
      throw Object.assign(new Error('Editorial text is required.'), { statusCode: 400 });
    }
    const guard = evaluateInputGuardrail({ query: 'editorial hint slice', submittedCode: code });
    if (!guard.allowed) {
      throw Object.assign(new Error(guard.safeMessage), { statusCode: 400 });
    }

    const { childChunks } = chunkStructuredDocument({
      documentKey: `editorial:${problemKey || 'custom'}`,
      rawText: cleanEditorial,
      maxChildTokens: 160,
    });
    const chunkVecs = await this.localEmbedFallback.embedDocuments(childChunks.map((c) => c.content));
    const probeText = `${problemKey || ''} ${language} ${String(code || '').slice(0, 800)}`;
    const probeVec = await this.localEmbedFallback.embedQuery(probeText);

    const ranked = childChunks
      .map((chunk, i) => ({
        ...chunk,
        similarity: cosineSimilarity(probeVec, chunkVecs[i]),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 2);

    const topExcerpt = ranked.map((r) => r.content).join('\n---\n').slice(0, 500);
    const tpl = getPromptTemplate('editorial_slicer');
    const res = await this.llmHarness.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                `User's current ${language} code:\n${wrapUntrustedBlock('code', code || '// No code yet')}`,
                `Top matched editorial slices (do NOT reveal full code):\n${wrapUntrustedBlock('retrieved_chunk', topExcerpt)}`,
              ].join('\n\n'),
            },
          ],
        },
      ],
      systemInstruction: tpl.system,
      schema: EditorialSliceSchema,
      maxOutputTokens: 450,
      traceId,
      fallbackValue: {
        matchedStepTitle: ranked[0]?.metadata?.heading || 'Relevant Editorial Step',
        missingLemmaHint: neutralizePromptInjection(String(ranked[0]?.content || topExcerpt).slice(0, 240)),
        relevantExcerpt: String(ranked[0]?.content || '').slice(0, 220),
        nextMicroAction: 'Check how your current loop/state update compares against this invariant without rewriting everything.',
      },
    });

    return { slice: res.data, matchedChunks: ranked.length, traceId };
  }

  async validateSolution({ code, language = 'python', problemKey = null, testCases = null, execute = true, userId = 'anonymous', traceId = `val-${Date.now()}` }) {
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
    let probMeta = null;
    if (!resolvedCases && problemKey) {
      try {
        const res = await pgQuery('SELECT title, topics, test_cases FROM dsa_problems WHERE problem_key = $1', [problemKey]);
        probMeta = res.rows[0] || null;
        if (probMeta?.test_cases?.length) {
          resolvedCases = probMeta.test_cases;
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

    // Automatically index passed solutions into Past-Submissions Memory RAG
    let savedToMemory = false;
    if (execRes.executionStatus === 'passed' && userId && userId !== 'anonymous') {
      try {
        await this.saveSubmissionMemory({
          userId,
          problemKey: problemKey || 'custom',
          title: probMeta?.title || problemKey || 'Validated Solution',
          language: adapter.id,
          code,
          topics: probMeta?.topics || ['submission'],
          executionStatus: 'passed',
          traceId,
        });
        savedToMemory = true;
      } catch {
        // non-fatal
      }
    }
    return { ...execRes, savedToMemory, traceId };
  }

  /**
   * Coach: one agent run over a learner's attempt (see core/coachGraph.js). It runs the tests, diagnoses
   * the code, looks up the learner's own past solutions, notes and repeated mistakes, grounds the advice
   * in the textbook, updates learner memory, and returns one report plus the trail of tool calls.
   */
  async coachAttempt({
    userId = 'anonymous',
    problemKey = null,
    problemStatement = '',
    code = '',
    language = 'python',
    revealSolution = false,
    traceId = `coach-${Date.now()}`,
    onEvent = null,
  }) {
    const start = Date.now();
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Sign in to use the Coach: it works from your own notes, solutions and history.'), { statusCode: 401 });
    }
    const adapter = getLanguageAdapter(language);

    let problem = { key: null, title: 'Custom problem', statement: String(problemStatement || ''), topics: [], difficulty: 'medium' };
    if (problemKey) {
      const res = await pgQuery('SELECT problem_key, title, statement, topics, difficulty FROM dsa_problems WHERE problem_key = $1', [problemKey]);
      const row = res.rows[0];
      if (!row) throw Object.assign(new Error(`Problem not found: ${problemKey}`), { statusCode: 404 });
      problem = { key: row.problem_key, title: row.title, statement: row.statement || '', topics: row.topics || [], difficulty: row.difficulty || 'medium' };
    }

    const graph = createCoachGraph({
      service: this,
      llm: this.llmHarness,
      llmAvailable: this.llmHarness !== defaultLlmHarness || config.llmAvailable,
      learnerMemory: this.learnerMemory,
      findSimilarProblems: (args) => this.findSimilarProblems(args),
      onEvent,
    });
    const out = await graph.invoke({ userId, problem, code: String(code), language: adapter.id, revealSolution: Boolean(revealSolution), traceId });

    metricsService.inc('coachRuns');
    await this.recordAudit({
      traceId,
      actor: 'API',
      agentOrTool: 'Coach',
      status: out.report?.verdict?.status === 'blocked' ? 'BLOCKED' : 'SUCCESS',
      durationMs: Date.now() - start,
      userId,
      inputPreview: `${problem.key || 'custom'} [${adapter.id}]`,
      outputPreview: String(out.report?.verdict?.label || '').slice(0, 200),
      metadata: { tools: (out.trail || []).map((t) => `${t.tool}:${t.status}`) },
    });
    // Mistake Memory: keep this attempt so later runs can find it. A failure here never fails the coach run.
    const attemptSaved = await this.recordAttempt({ userId, problem, code: String(code), language: adapter.id, report: out.report, traceId })
      .then((r) => Boolean(r))
      .catch((err) => {
        logger.warn({ event: 'attempt_record_failed', traceId, error: err.message });
        return false;
      });
    this._touchLibrary(userId); // the attempt changed the learner's memory, so cached briefs are stale
    // Only the report and the trail leave the service: never the raw analysis or other graph state.
    return { traceId, problemKey: problem.key, problemTitle: problem.title, report: out.report, trail: out.trail || [], attemptSaved };
  }

  /**
   * A learner's own private documents with metadata and text, newest first: from PostgreSQL, or from the
   * in-memory copy when the database is not reachable.
   */
  async _userDocuments({ userId, docType = null, ids = null, externalIds = null, problemKey = null, topic = null, limit = 20 }) {
    if (!userId || userId === 'anonymous') return [];
    try {
      return await this.vectorStore.listUserDocuments({ userId, docType, ids, externalIds, problemKey, topic, limit });
    } catch {
      const want = (d) =>
        (!docType || d.docType === docType) &&
        (!ids || ids.map(String).includes(String(d.id))) &&
        (!externalIds || externalIds.includes(d.externalId)) &&
        (!problemKey || d.metadata?.problemKey === problemKey) &&
        (!topic || (d.topics || []).includes(topic));
      return (this.privateNotesByUser.get(userId) || [])
        .filter(want)
        .slice(0, limit)
        .map((d) => ({ id: String(d.id), externalId: d.externalId, title: d.title, docType: d.docType, language: d.language, topics: d.topics || [], metadata: d.metadata || {}, createdAt: d.createdAt, updatedAt: d.createdAt, content: d.rawText || '' }));
    }
  }

  /**
   * Mistake Memory, write side: stores one coached attempt (code, verdict, bug types, the missing idea) as a
   * private "attempt" document. The same code on the same problem replaces itself; only the newest 3
   * attempts per problem and 60 in total are kept.
   */
  async recordAttempt({ userId, problem = {}, code = '', language = 'python', report = null, traceId = `attempt-${Date.now()}` }) {
    if (!userId || userId === 'anonymous' || !report || report.verdict?.status === 'blocked') return null;
    const cleanCode = redactPII(String(code || '')).trim();
    if (cleanCode.length < 10) return null;
    const out = attemptOutcome(report);
    const key = problem.key || null;
    const slug = String(key || `custom-${sha256(String(problem.statement || problem.title || '')).slice(0, 10)}`).slice(0, 60);
    const res = await this._indexPrivateDocument({
      userId,
      sourceKey: `user-attempts-${userId}`,
      sourceName: `Attempts (${userId})`,
      sourceType: 'markdown',
      connectorType: 'attempt',
      uri: `private://attempts/${userId}/${slug}`,
      externalId: `attempt-${userId}-${slug}-${language}-${sha256(cleanCode).slice(0, 12)}`,
      title: `Attempt: ${problem.title || 'Custom problem'}`,
      docType: 'attempt',
      language,
      topics: [...new Set([...(problem.topics || []), 'attempt'])],
      rawText: buildAttemptText({ problem, code: cleanCode, language, report }),
      metadata: {
        problemKey: key,
        problemTitle: String(problem.title || 'Custom problem').slice(0, 160),
        language,
        status: out.status,
        verified: out.verified,
        passed: out.passed,
        failed: out.failed,
        testsPassed: Number(report.verdict?.testsPassed) || 0,
        testsTotal: Number(report.verdict?.testsTotal) || 0,
        bugTypes: out.bugTypes,
        headline: String(report.headline || '').slice(0, 200),
        missingIdea: out.failed ? String(report.missingIdea || '').slice(0, 600) : '',
        code: cleanCode.slice(0, 4000),
        traceId,
      },
    });
    metricsService.inc('attemptsIndexed');

    // Keep the library small: the newest 3 per problem, 60 overall.
    try {
      const stale = [];
      if (key) stale.push(...(await this._userDocuments({ userId, docType: 'attempt', problemKey: key, limit: 50 })).slice(3));
      stale.push(...(await this._userDocuments({ userId, docType: 'attempt', limit: 100 })).slice(60));
      for (const id of new Set(stale.map((d) => d.id))) await this.deletePersonalNote({ documentId: id, userId });
    } catch (err) {
      logger.warn({ event: 'attempt_prune_failed', traceId, error: err.message });
    }
    return res.note;
  }

  /**
   * Mistake Memory, read side: the learner's past attempts on OTHER problems that went wrong the same way
   * (a shared bug type) or on the same specific topic, found by similarity over their own code and
   * mistakes. Each comes with what fixed it then: their saved lesson, or a later passing attempt.
   */
  async findSimilarMistakes({ userId, code = '', problemKey = null, query = '', topics = null, bugTypes = [], topK = 2 }) {
    if (!userId || userId === 'anonymous') return { matches: [] };
    let problemTopics = Array.isArray(topics) ? topics.map(String) : [];
    if (!Array.isArray(topics) && problemKey) {
      const row = (await pgQuery('SELECT topics FROM dsa_problems WHERE problem_key = $1', [problemKey]).catch(() => ({ rows: [] }))).rows[0];
      problemTopics = row?.topics || [];
    }
    const bugs = (bugTypes || []).map(String);
    const q = [bugs.map(bugWords).join(', '), problemTopics.join(' '), String(query || ''), String(code || '').slice(0, 1500)]
      .filter((x) => x.trim())
      .join('\n')
      .trim();
    if (!q) return { matches: [] };

    const res = await this.queryKnowledgeBase({ query: q, topK: 8, mode: 'hybrid', filters: { visibility: 'private', docType: 'attempt' }, userId });
    const ids = [...new Set((res.matches || []).map((m) => String(m.documentId || '')).filter(Boolean))];
    if (ids.length === 0) return { matches: [] };
    const docs = await this._userDocuments({ userId, docType: 'attempt', ids, limit: ids.length });
    const byId = new Map(docs.map((d) => [String(d.id), d]));

    const found = [];
    for (const id of ids) {
      const d = byId.get(id);
      const meta = d?.metadata || {};
      if (!d || !meta.failed) continue;
      if (problemKey && meta.problemKey === problemKey) continue; // the same problem is not "a mistake you made before elsewhere"
      const rel = relateAttempt(meta, d.topics || [], { bugTypes: bugs, topics: problemTopics });
      if (rel.match === 'none') continue;
      found.push({ d, meta, rel });
    }
    found.sort((a, b) => (a.rel.match === b.rel.match ? 0 : a.rel.match === 'same_mistake' ? -1 : 1));

    const matches = [];
    for (const { d, meta, rel } of found.slice(0, Math.max(1, Math.min(Number(topK) || 2, 5)))) {
      matches.push(
        PastMistakeSchema.parse({
          documentId: String(d.id),
          problemKey: meta.problemKey || null,
          problemTitle: String(meta.problemTitle || d.title || 'a problem').replace(/^Attempt:\s*/, ''),
          date: d.createdAt ? new Date(d.createdAt).toISOString() : null,
          match: rel.match,
          sharedBugTypes: rel.sharedBugTypes,
          sharedTopics: rel.sharedTopics,
          bugTypes: (meta.bugTypes || []).map(String),
          verified: Boolean(meta.verified),
          whatWentWrong: String(meta.missingIdea || meta.headline || '').slice(0, 600),
          code: codeExcerpt(meta.code, 14),
          fix: await this._findFix(userId, meta.problemKey),
        })
      );
    }
    return { matches };
  }

  /** What fixed a problem for this learner: their saved lesson on it, else a later attempt that passed every test. */
  async _findFix(userId, problemKey) {
    if (!problemKey) return null;
    const [lesson] = await this._userDocuments({ userId, docType: 'lesson', externalIds: [`lesson-${userId}-${problemKey}`], limit: 1 });
    const idea = lesson ? lessonIdea(lesson.content) : '';
    if (idea) return { origin: 'my_lesson', text: idea, code: '' };
    const passed = (await this._userDocuments({ userId, docType: 'attempt', problemKey, limit: 5 })).find((d) => d.metadata?.passed);
    if (passed) {
      const m = passed.metadata;
      return { origin: 'my_attempt', text: `Your later attempt passed all ${m.testsTotal || ''} tests.`.replace('all  tests', 'all tests'), code: codeExcerpt(m.code, 14) };
    }
    return null;
  }

  /**
   * My Revision Pack: what to revise now, built only from retrieval over the learner's history. Topics come
   * from due reviews, weak topics and recent mistakes; each topic gets flashcards from the learner's own
   * lesson and past mistake, and a textbook passage only when the textbook really covers the topic.
   */
  async buildRevisionPack({ userId, traceId = `revision-${Date.now()}` }) {
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Sign in to see your revision pack: it is built from your own history.'), { statusCode: 401 });
    }
    const cacheKey = `revpack:${sha256(`${userId}|${this.libraryVersionByUser.get(userId) || 0}`)}`;
    const cached = await cacheService.get(cacheKey).catch(() => null);
    if (cached?.topics) return { ...cached, traceId, cached: true };

    const [profile, recent] = await Promise.all([
      this.learnerMemory.getLearnerProfile(userId).catch(() => ({})),
      this._userDocuments({ userId, docType: 'attempt', limit: 20 }).catch(() => []),
    ]);
    const picked = pickRevisionTopics(profile, recent.filter((d) => d.metadata?.failed), 5);

    const topics = await Promise.all(
      picked.map(async (t) => {
        const [lessons, attempts, book] = await Promise.all([
          this._userDocuments({ userId, docType: 'lesson', topic: t.topic, limit: 1 }).catch(() => []),
          this._userDocuments({ userId, docType: 'attempt', topic: t.topic, limit: 10 }).catch(() => []),
          this.queryKnowledgeBase({ query: topicName(t.topic), topK: 1, userId: 'anonymous', focusTopics: [t.topic] }).catch(() => ({ matches: [], coverage: 'unknown' })),
        ]);
        const coverage = book.coverage || 'unknown';
        const passage = coverage === 'covered' ? (book.matches || [])[0] || null : null;
        return RevisionTopicSchema.parse({
          ...t,
          label: topicName(t.topic),
          coverage,
          cards: buildRevisionCards({ lesson: lessons[0] || null, mistake: attempts.find((d) => d.metadata?.failed) || null, passage }),
        });
      })
    );

    metricsService.inc('revisionPacksBuilt');
    const payload = { traceId, generatedAt: new Date().toISOString(), topics, cached: false };
    await cacheService.set(cacheKey, payload, 600).catch(() => {});
    return payload;
  }

  /** Marks a learner's private library or memory as changed, so their cached briefs are rebuilt. */
  _touchLibrary(userId) {
    if (!userId || userId === 'anonymous') return;
    this.libraryVersionByUser.set(userId, (this.libraryVersionByUser.get(userId) || 0) + 1);
  }

  /**
   * Problem Brief: retrieval before the learner writes code (see core/briefingGraph.js). Finds the pattern
   * in the textbook, the learner's own notes, saved lessons and past solutions, their repeated mistakes,
   * and a short solve path whose steps name their sources. Anonymous callers get the textbook only.
   */
  async briefProblem({
    userId = 'anonymous',
    problemKey = null,
    problemStatement = '',
    language = 'python',
    revealSolution = false,
    traceId = `brief-${Date.now()}`,
    onEvent = null,
  }) {
    const start = Date.now();
    const adapter = getLanguageAdapter(language);
    const who = userId || 'anonymous';

    let problem = { key: null, title: 'Custom problem', statement: String(problemStatement || '').trim(), topics: [], difficulty: 'medium', hints: [] };
    if (problemKey) {
      const res = await pgQuery('SELECT problem_key, title, statement, topics, difficulty, hints FROM dsa_problems WHERE problem_key = $1', [problemKey]);
      const row = res.rows[0];
      if (!row) throw Object.assign(new Error(`Problem not found: ${problemKey}`), { statusCode: 404 });
      problem = { key: row.problem_key, title: row.title, statement: row.statement || '', topics: row.topics || [], difficulty: row.difficulty || 'medium', hints: Array.isArray(row.hints) ? row.hints : [] };
    } else if (problem.statement.length < 10) {
      throw Object.assign(new Error('Pick a problem or write the problem statement first.'), { statusCode: 400 });
    }

    const cacheKey = `brief:${sha256(
      [who, this.libraryVersionByUser.get(who) || 0, problem.key || problem.statement, adapter.id, Boolean(revealSolution)].join('|')
    )}`;
    const cached = await cacheService.get(cacheKey).catch(() => null);
    if (cached?.brief) return { ...cached, traceId, cached: true };

    const graph = createBriefingGraph({
      service: this,
      llm: this.llmHarness,
      llmAvailable: this.llmHarness !== defaultLlmHarness || config.llmAvailable,
      findSimilarProblems: (args) => this.findSimilarProblems(args),
      getTemplates: ({ problem: p, language: lang, userId: uid }) =>
        this.getStarterTemplates({ problemKey: p.key || 'custom', query: `${p.title} ${String(p.statement).slice(0, 200)}`, topics: p.topics, language: lang, userId: uid, limit: 2 }),
      onEvent,
    });
    const out = await graph.invoke({ userId: who, problem, language: adapter.id, revealSolution: Boolean(revealSolution), traceId });

    metricsService.inc('briefRuns');
    await this.recordAudit({
      traceId,
      actor: 'API',
      agentOrTool: 'Brief',
      status: out.report?.blocked ? 'BLOCKED' : 'SUCCESS',
      durationMs: Date.now() - start,
      userId: who,
      inputPreview: `${problem.key || 'custom'} [${adapter.id}]`,
      outputPreview: String(out.report?.pattern?.name || '').slice(0, 200),
      metadata: { tools: (out.trail || []).map((t) => `${t.tool}:${t.status}`), sources: (out.report?.sources || []).length },
    });

    const payload = { traceId, problemKey: problem.key, problemTitle: problem.title, brief: out.report, trail: out.trail || [], cached: false };
    if (!out.report?.blocked) await cacheService.set(cacheKey, payload, 600).catch(() => {});
    return payload;
  }

  /**
   * Lesson write-back: stores what one attempt taught the learner as a short card in their private library,
   * where later briefs and coach runs retrieve it. One card per learner and problem; saving again replaces it.
   */
  async saveLessonCard({
    userId,
    problemKey = null,
    problemTitle = '',
    language = 'python',
    verdict = '',
    headline = '',
    missingIdea = '',
    hint = '',
    bugTypes = [],
    sources = [],
    traceId = `lesson-${Date.now()}`,
  }) {
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Sign in to save lessons to your library.'), { statusCode: 401 });
    }
    const idea = String(missingIdea || '').trim();
    if (idea.length < 10) throw Object.assign(new Error('There is no lesson to save yet: run Coach me first.'), { statusCode: 400 });

    let title = String(problemTitle || '').trim() || 'Custom problem';
    let topics = [];
    if (problemKey) {
      const res = await pgQuery('SELECT title, topics FROM dsa_problems WHERE problem_key = $1', [problemKey]);
      const row = res.rows[0];
      if (!row) throw Object.assign(new Error(`Problem not found: ${problemKey}`), { statusCode: 404 });
      title = row.title;
      topics = row.topics || [];
    }
    const adapterLang = getLanguageAdapter(language).id;
    const line = (label, value) => (String(value || '').trim() ? `${label}: ${neutralizePromptInjection(String(value)).trim()}` : '');
    const bugs = (bugTypes || []).map((b) => String(b).replace(/_/g, ' ')).filter(Boolean);
    // The idea comes first: it is what a later brief or coach run quotes.
    const rawText = [
      `# Lesson: ${title}${problemKey ? ` (${problemKey})` : ''}`,
      line('The idea I was missing', idea),
      line('Next time', hint),
      line('Mistake type', bugs.join(', ')),
      line('What happened', headline),
      line('Result', verdict),
      line('Topics', topics.join(', ')),
      line('Where it comes from', (sources || []).join('; ')),
    ]
      .filter(Boolean)
      .join('\n\n');

    const slug = String(problemKey || sha256(title).slice(0, 12)).slice(0, 60);
    const res = await this._indexPrivateDocument({
      userId,
      sourceKey: `user-lessons-${userId}`,
      sourceName: `Lessons (${userId})`,
      sourceType: 'markdown',
      connectorType: 'lesson',
      uri: `private://lessons/${userId}/${slug}`,
      externalId: `lesson-${userId}-${slug}`,
      title: `Lesson: ${title}`,
      docType: 'lesson',
      language: adapterLang,
      topics: [...new Set([...topics, 'lesson'])],
      rawText,
      metadata: { problemKey, verdict, bugTypes },
    });
    metricsService.inc('lessonsSaved');
    return { ...res, traceId };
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

  async createConversation({ conversationId, userId, role = 'user', title, mode, preferredLanguage }) {
    return this.checkpointer.createConversation({ conversationId, userId, role, title, mode, preferredLanguage });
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

  async adviseCompanyPrep({ user, companySlug, goal = '', daysAvailable = 7, traceId = `adv-${Date.now()}`, onEvent = null }) {
    const out = await runCompanyAdvisor({
      user,
      companySlug,
      goal,
      daysAvailable,
      traceId,
      onEvent,
      deps: {
        llmHarness: this.llmHarness,
        companyService,
        service: this,
      },
    });
    if (user?.id && !out?.guide?.blocked) {
      const today = new Date().toISOString().slice(0, 10);
      await gamificationService.awardXp({
        userId: user.id,
        eventKey: `advisor:${user.id}:${companySlug}:${today}`,
        eventType: 'advisor_completed',
        xp: XP_VALUES.advisor_completed,
        companySlug,
      });
    }
    return out;
  }

  async getCheatSheet({ slug, user, requireDownload = false }) {
    return companyService.getCheatSheet({ slug, user, requireDownload });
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

    if (dbHealth.healthy) {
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
