import { Annotation, StateGraph, START, END } from '@langchain/langgraph';
import config from '../config/index.js';
import { createVectorStore } from '../db/vectorStore.js';
import { createEmbeddingProvider } from '../ingestion/embeddings/embeddingProvider.js';
import { defaultLlmHarness } from '../prompts/llmHarness.js';
import { buildAgentContext, neutralizePromptInjection, wrapUntrustedBlock } from '../prompts/contextBuilder.js';
import { getPromptTemplate } from '../prompts/templates/index.js';
import {
  IntentClassificationSchema,
  QueryPlanSchema,
  ProblemSolutionSchema,
  CodeAnalysisSchema,
  VisionExtractionSchema,
  verifyCitations,
} from '../prompts/schemas.js';
import { executeInSandbox } from '../execution/sandboxRunner.js';
import { generateConstraintEdgeCases } from '../execution/testSuites.js';
import { evaluateInputGuardrail, applyOutputGuardrail, createStreamScrubber, hasRestrictedSandboxApi } from '../prompts/guardrails.js';
import { defaultCheckpointer } from './pgCheckpointer.js';
import { logger, logAgentAction } from './utils/logger.js';

export const SwarmState = Annotation.Root({
  userQuery: Annotation({ reducer: (_x, y) => y ?? _x, default: () => '' }),
  submittedCode: Annotation({ reducer: (_x, y) => y ?? _x, default: () => '' }),
  language: Annotation({ reducer: (_x, y) => y ?? _x, default: () => 'python' }),
  hintMode: Annotation({ reducer: (_x, y) => y ?? _x, default: () => false }),
  revealSolution: Annotation({ reducer: (_x, y) => y ?? _x, default: () => false }),
  executeCode: Annotation({ reducer: (_x, y) => y ?? _x, default: () => false }),
  problemKey: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  filters: Annotation({ reducer: (_x, y) => y ?? _x, default: () => ({}) }),
  retrievalMode: Annotation({ reducer: (_x, y) => y ?? _x, default: () => 'hybrid' }),
  threadId: Annotation({ reducer: (_x, y) => y ?? _x, default: () => 'default-thread' }),
  userId: Annotation({ reducer: (_x, y) => y ?? _x, default: () => 'anonymous' }),
  traceId: Annotation({ reducer: (_x, y) => y ?? _x, default: () => `trace-${Date.now()}` }),
  guardrailReport: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),

  intentClassification: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  queryPlan: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  retrievedChunks: Annotation({ reducer: (_x, y) => y ?? _x, default: () => [] }),
  retrievedContext: Annotation({ reducer: (_x, y) => y ?? _x, default: () => '' }),
  problemSolution: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  codeAnalysis: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  validationResult: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  finalAnswer: Annotation({ reducer: (_x, y) => y ?? _x, default: () => '' }),
  // Who wrote finalAnswer: 'model' (complete), 'model_partial' (stream cut off) or 'fallback' (rule-based).
  // Only 'model' answers may be cached.
  answerSource: Annotation({ reducer: (_x, y) => y ?? _x, default: () => 'fallback' }),
  citations: Annotation({ reducer: (_x, y) => y ?? _x, default: () => [] }),
  conversationSummary: Annotation({ reducer: (_x, y) => y ?? _x, default: () => '' }),
  history: Annotation({ reducer: (_x, y) => y ?? _x, default: () => [] }),
  imageAttachment: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  visionExtraction: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
  compareEntities: Annotation({ reducer: (_x, y) => y ?? _x, default: () => [] }),
  learnerProfileText: Annotation({ reducer: (_x, y) => y ?? _x, default: () => '' }),
  privateNoteCandidates: Annotation({ reducer: (_x, y) => y ?? _x, default: () => [] }),

  cumulativeTokens: Annotation({ reducer: (x, y) => (x || 0) + (y || 0), default: () => 0 }),
  modelCalls: Annotation({ reducer: (x, y) => (x || 0) + (y || 0), default: () => 0 }),
  agentTrace: Annotation({ reducer: (x, y) => [...(x || []), ...(y || [])], default: () => [] }),
  error: Annotation({ reducer: (_x, y) => y ?? _x, default: () => null }),
});

export function heuristicIntentFallback(state) {
  const hasCode = Boolean(state.submittedCode && state.submittedCode.trim().length > 0);
  const q = String(state.userQuery || '').toLowerCase();
  const isDebug = hasCode && /(bug|fix|error|wrong|fail|debug|why does)/i.test(q);
  const isAnalyzeOnly = hasCode && /(complexity|big-o|analyze|review|time|space)/i.test(q) && !/(solve|implement|hint)/i.test(q);
  const isProblem = /(solve|implement|leetcode|codeforces|knapsack|two sum|given an array|given a tree|algorithm for|hint)/i.test(q);

  if (isDebug || isAnalyzeOnly) {
    return {
      intent: isDebug ? 'DEBUGGING' : 'CODE_ANALYSIS',
      needsRetrieval: false,
      needsProblemSolver: false,
      needsCodeAnalysis: true,
      needsValidation: true,
      confidence: 0.7,
      reason: 'Heuristic code-submitted classification',
    };
  }
  if (isProblem && hasCode) {
    return {
      intent: 'MULTI_CAPABILITY',
      needsRetrieval: true,
      needsProblemSolver: true,
      needsCodeAnalysis: true,
      needsValidation: true,
      confidence: 0.75,
      reason: 'Problem solving + submitted code analysis',
    };
  }
  if (isProblem) {
    return {
      intent: 'PROBLEM_SOLVING',
      needsRetrieval: true,
      needsProblemSolver: true,
      needsCodeAnalysis: false,
      needsValidation: true,
      confidence: 0.75,
      reason: 'Algorithmic problem solving request',
    };
  }
  return {
    intent: 'CONCEPTUAL_DSA',
    needsRetrieval: true,
    needsProblemSolver: true,
    needsCodeAnalysis: false,
    needsValidation: false,
    confidence: 0.75,
    reason: 'Conceptual DSA knowledge retrieval',
  };
}

export function detectCompareEntities(queryText = '') {
  const clean = String(queryText || '').trim().replace(/[?.!]+$/, '');
  if (!clean || clean.length > 160) return [];

  const diffMatch = clean.match(/difference(?:s)?\s+between\s+(.+?)\s+and\s+(.+)/i);
  if (diffMatch) {
    return [diffMatch[1].trim(), diffMatch[2].trim()].filter(Boolean);
  }
  const cmpMatch = clean.match(/\bcompare\s+(.+?)\s+(?:vs\.?|versus|and|with)\s+(.+)/i);
  if (cmpMatch) {
    return [cmpMatch[1].trim(), cmpMatch[2].trim()].filter(Boolean);
  }
  const vsMatch = clean.match(/^(.+?)\s+(?:vs\.?|versus)\s+(.+)$/i);
  if (vsMatch) {
    return [vsMatch[1].trim(), vsMatch[2].trim()].filter(Boolean);
  }
  return [];
}

function checkBudgetExceeded(state) {
  if ((state.cumulativeTokens || 0) >= config.maxTokenBudget) {
    return `Token budget cap reached (${config.maxTokenBudget})`;
  }
  if ((state.modelCalls || 0) >= config.maxModelCalls) {
    return `Max model call limit reached (${config.maxModelCalls})`;
  }
  return null;
}

export function createMultiAgentSwarm(deps = {}) {
  const llm = deps.llmHarness || defaultLlmHarness;
  const vectorStore = deps.vectorStore || createVectorStore();
  const embeddingProvider = deps.embeddingProvider || createEmbeddingProvider();
  const checkpointer = deps.checkpointer || defaultCheckpointer;
  const sandboxRunner = deps.sandboxRunner || executeInSandbox;
  const onEvent = deps.onEvent || null;

  const emitStep = (traceId, node, payload = {}) => {
    if (typeof onEvent === 'function') {
      onEvent({ type: 'node_complete', traceId, node, ...payload });
    }
  };

  const emitStart = (traceId, node, label = '') => {
    if (typeof onEvent === 'function') {
      onEvent({ type: 'node_start', traceId, node, label });
    }
  };

  const emitToken = (traceId, delta) => {
    if (typeof onEvent === 'function' && delta) {
      onEvent({ type: 'token', traceId, delta });
    }
  };

  // 0. Input Security, Privacy & Domain Guardrail Node
  async function inputGuardrailNode(state) {
    const start = Date.now();
    emitStart(state.traceId, 'inputGuardrail', 'Checking input guardrails');
    const evaluation = evaluateInputGuardrail({
      query: state.userQuery,
      submittedCode: state.submittedCode,
    });

    emitStep(state.traceId, 'inputGuardrail', {
      allowed: evaluation.allowed,
      flags: evaluation.flags,
    });

    if (!evaluation.allowed) {
      logAgentAction({
        traceId: state.traceId,
        agent: 'InputGuardrail',
        tool: 'SecurityPolicyCheck',
        input: String(state.userQuery || '').slice(0, 120),
        output: evaluation.blockedReason,
        durationMs: Date.now() - start,
        status: 'BLOCKED',
      });
      return {
        guardrailReport: {
          allowed: false,
          blockedReason: evaluation.blockedReason,
          category: evaluation.category,
          flags: evaluation.flags,
        },
        finalAnswer: evaluation.safeMessage,
        intentClassification: {
          intent: 'GUARDRAIL_BLOCKED',
          needsRetrieval: false,
          needsProblemSolver: false,
          needsCodeAnalysis: false,
          needsValidation: false,
          confidence: 1,
          reason: evaluation.blockedReason,
        },
        agentTrace: [
          {
            node: 'inputGuardrail',
            durationMs: Date.now() - start,
            status: 'BLOCKED',
            reason: evaluation.blockedReason,
          },
        ],
      };
    }

    return {
      userQuery: evaluation.sanitizedQuery,
      submittedCode: evaluation.sanitizedCode,
      guardrailReport: {
        allowed: true,
        blockedReason: null,
        category: evaluation.category,
        flags: evaluation.flags,
        unsafeCodeForSandbox: evaluation.unsafeCodeForSandbox,
      },
      agentTrace: [
        {
          node: 'inputGuardrail',
          durationMs: Date.now() - start,
          status: 'SUCCESS',
          flags: evaluation.flags,
        },
      ],
    };
  }

  // 0.5 Multimodal Vision Extraction Node (Whiteboard / DP Table / Graph Diagram / Screenshot)
  async function visionExtractorNode(state) {
    const start = Date.now();
    if (!state.imageAttachment?.dataBase64) {
      return { agentTrace: [{ node: 'visionExtractor', durationMs: 0, status: 'SKIPPED' }] };
    }

    emitStart(state.traceId, 'visionExtractor', 'Extracting problem & diagram from image');
    const fallbackVision = {
      extractedProblem: neutralizePromptInjection(state.userQuery || 'Visual DSA diagram attached.'),
      dataStructureType: 'diagram',
      nodesOrDimensions: '',
      constraints: [],
      recurrenceOrRelations: '',
      suggestedTopics: ['graphs', 'dynamic-programming'],
      retrievalQueries: [neutralizePromptInjection(state.userQuery).slice(0, 160) || 'graph dynamic programming'],
    };

    if (checkBudgetExceeded(state) || !config.llmAvailable) {
      emitStep(state.traceId, 'visionExtractor', { status: 'FALLBACK' });
      return {
        visionExtraction: fallbackVision,
        agentTrace: [{ node: 'visionExtractor', durationMs: Date.now() - start, status: 'FALLBACK' }],
      };
    }

    const tpl = getPromptTemplate('vision_extractor');
    const res = await llm.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `User prompt alongside image: ${wrapUntrustedBlock('query', state.userQuery || 'Analyze this DSA problem or diagram.')}`,
            },
            {
              inlineData: {
                mimeType: state.imageAttachment.mimeType,
                data: state.imageAttachment.dataBase64,
              },
            },
          ],
        },
      ],
      systemInstruction: tpl.system,
      schema: VisionExtractionSchema,
      maxOutputTokens: 700,
      traceId: state.traceId,
      fallbackValue: fallbackVision,
    });

    const sanitizedVision = {
      ...res.data,
      extractedProblem: neutralizePromptInjection(res.data.extractedProblem || ''),
      recurrenceOrRelations: neutralizePromptInjection(res.data.recurrenceOrRelations || ''),
      constraints: (res.data.constraints || []).map((c) => neutralizePromptInjection(c)),
    };

    const mergedQueryParts = [
      state.userQuery,
      sanitizedVision.extractedProblem ? `[Visual Context]: ${sanitizedVision.extractedProblem}` : '',
      sanitizedVision.dataStructureType && sanitizedVision.dataStructureType !== 'unknown'
        ? `[Structure]: ${sanitizedVision.dataStructureType} ${sanitizedVision.nodesOrDimensions}`
        : '',
      sanitizedVision.recurrenceOrRelations ? `[Relations]: ${sanitizedVision.recurrenceOrRelations}` : '',
      sanitizedVision.constraints?.length ? `[Constraints]: ${sanitizedVision.constraints.join('; ')}` : '',
    ].filter(Boolean);

    emitStep(state.traceId, 'visionExtractor', {
      dataStructureType: sanitizedVision.dataStructureType,
      topics: sanitizedVision.suggestedTopics,
    });

    return {
      visionExtraction: sanitizedVision,
      userQuery: mergedQueryParts.join('\n'),
      cumulativeTokens: res.tokens,
      modelCalls: res.tokens > 0 ? 1 : 0,
      agentTrace: [
        {
          node: 'visionExtractor',
          durationMs: Date.now() - start,
          status: 'SUCCESS',
          dataStructureType: sanitizedVision.dataStructureType,
        },
      ],
    };
  }

  // 1. Intent Classifier Node
  async function intentClassifierNode(state) {
    const start = Date.now();
    emitStart(state.traceId, 'intentClassifier', 'Classifying intent');
    const fallback = heuristicIntentFallback(state);

    if (checkBudgetExceeded(state) || !config.llmAvailable) {
      emitStep(state.traceId, 'intentClassifier', { intent: fallback.intent });
      return {
        intentClassification: fallback,
        agentTrace: [{ node: 'intentClassifier', durationMs: Date.now() - start, status: 'FALLBACK' }],
      };
    }

    const tpl = getPromptTemplate('intent_classifier');
    const prompt = [
      `User Query: ${wrapUntrustedBlock('query', state.userQuery)}`,
      state.submittedCode ? `User Submitted Code Present: true (${state.language})` : 'User Submitted Code Present: false',
      `Hint-First Mode Requested: ${Boolean(state.hintMode)}`,
    ].join('\n');

    const res = await llm.generateStructured({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      systemInstruction: tpl.system,
      schema: IntentClassificationSchema,
      requiredFields: ['intent', 'needsRetrieval', 'needsProblemSolver', 'needsCodeAnalysis', 'needsValidation'],
      maxOutputTokens: 220,
      traceId: state.traceId,
      fallbackValue: fallback,
    });

    const groundedIntents = new Set(['CONCEPTUAL_DSA', 'PROBLEM_SOLVING', 'PROBLEM_LOOKUP', 'MULTI_CAPABILITY']);
    const classification = {
      ...res.data,
      needsRetrieval: res.data.needsRetrieval || groundedIntents.has(res.data.intent),
      needsCodeAnalysis: res.data.needsCodeAnalysis || Boolean(state.submittedCode?.trim()),
      needsValidation: res.data.needsValidation || Boolean(state.executeCode),
    };

    logAgentAction({
      traceId: state.traceId,
      agent: 'IntentClassifier',
      tool: 'ClassifyIntent',
      input: state.userQuery.slice(0, 120),
      output: classification.intent,
      durationMs: Date.now() - start,
    });
    emitStep(state.traceId, 'intentClassifier', { intent: classification.intent });

    return {
      intentClassification: classification,
      cumulativeTokens: res.tokens,
      modelCalls: res.tokens > 0 ? 1 : 0,
      agentTrace: [{ node: 'intentClassifier', durationMs: Date.now() - start, status: 'SUCCESS', intent: classification.intent }],
    };
  }

  // 2. Query Understanding & Planning Node
  async function queryPlannerNode(state) {
    const start = Date.now();
    emitStart(state.traceId, 'queryPlanner', 'Planning retrieval & constraints');
    const compareEntities = detectCompareEntities(state.userQuery);
    const fallbackPlan = {
      problemSummary: neutralizePromptInjection(state.userQuery),
      constraints: [],
      inputCharacteristics: '',
      targetLanguage: state.language || 'python',
      topics: [],
      retrievalQueries:
        compareEntities.length === 2
          ? compareEntities
          : [neutralizePromptInjection(state.userQuery).slice(0, 200) || 'data structures algorithms'],
      outputFormat: state.hintMode ? 'hints' : state.submittedCode ? 'code_review' : 'explanation',
    };

    if (checkBudgetExceeded(state) || !config.llmAvailable) {
      emitStep(state.traceId, 'queryPlanner', { topics: fallbackPlan.topics, compareEntities });
      return {
        queryPlan: fallbackPlan,
        compareEntities,
        agentTrace: [{ node: 'queryPlanner', durationMs: Date.now() - start, status: 'FALLBACK' }],
      };
    }

    const tpl = getPromptTemplate('query_planner');
    const prompt = [
      `Intent: ${state.intentClassification?.intent || 'CONCEPTUAL_DSA'}`,
      `Preferred Language: ${state.language || 'python'}`,
      `Hint Mode: ${Boolean(state.hintMode)}`,
      compareEntities.length === 2 ? `Compare Entities Detected: ${compareEntities.join(' VS ')}` : '',
      `Query: ${wrapUntrustedBlock('query', state.userQuery)}`,
    ]
      .filter(Boolean)
      .join('\n');

    const res = await llm.generateStructured({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      systemInstruction: tpl.system,
      schema: QueryPlanSchema,
      maxOutputTokens: 320,
      traceId: state.traceId,
      fallbackValue: fallbackPlan,
    });

    logAgentAction({
      traceId: state.traceId,
      agent: 'QueryPlanner',
      tool: 'PlanQuery',
      input: state.userQuery.slice(0, 120),
      output: JSON.stringify(res.data.retrievalQueries),
      durationMs: Date.now() - start,
    });
    emitStep(state.traceId, 'queryPlanner', { plan: res.data, compareEntities });

    return {
      queryPlan: res.data,
      compareEntities,
      cumulativeTokens: res.tokens,
      modelCalls: res.tokens > 0 ? 1 : 0,
      agentTrace: [{ node: 'queryPlanner', durationMs: Date.now() - start, status: 'SUCCESS', compareEntities }],
    };
  }

  // 3. Hybrid Retrieval Agent Node (pgvector + PostgreSQL FTS + RRF + Parent Expansion + Dual Compare Mode)
  async function retrievalAgentNode(state) {
    const start = Date.now();
    const compareEntities = Array.isArray(state.compareEntities) && state.compareEntities.length === 2 ? state.compareEntities : [];
    const isCompare = compareEntities.length === 2;
    emitStart(
      state.traceId,
      'retrievalAgent',
      isCompare ? `Dual parallel RAG: ${compareEntities[0]} vs ${compareEntities[1]}` : 'Searching hybrid pgvector + FTS index'
    );
    const queries = isCompare
      ? compareEntities
      : state.queryPlan?.retrievalQueries?.length
        ? state.queryPlan.retrievalQueries
        : state.visionExtraction?.retrievalQueries?.length
          ? state.visionExtraction.retrievalQueries
          : [state.userQuery];
    const primaryQuery = queries.join(' ');

    try {
      // The authenticated userId is applied last so client filters can never override it.
      const mergedFilters = {
        ...(state.filters || {}),
        userId: state.userId || 'anonymous',
      };
      if (!mergedFilters.language && state.language && state.language !== 'agnostic') {
        mergedFilters.language = state.language;
      }

      const mode = state.retrievalMode || 'hybrid';
      let chunks = [];
      try {
        if (isCompare) {
          const [qA, qB] = compareEntities;
          const [vecA, vecB] =
            mode !== 'lexical'
              ? await Promise.all([embeddingProvider.embedQuery(qA), embeddingProvider.embedQuery(qB)])
              : [null, null];
          const [hitsA, hitsB] = await Promise.all([
            vectorStore.hybridSearch(qA, vecA, { mode, filters: mergedFilters, finalTopK: 3 }),
            vectorStore.hybridSearch(qB, vecB, { mode, filters: mergedFilters, finalTopK: 3 }),
          ]);
          const seenCompare = new Set();
          for (const h of hitsA) {
            if (!seenCompare.has(h.citationId)) {
              seenCompare.add(h.citationId);
              chunks.push({ ...h, compareEntity: qA });
            }
          }
          for (const h of hitsB) {
            if (!seenCompare.has(h.citationId)) {
              seenCompare.add(h.citationId);
              chunks.push({ ...h, compareEntity: qB });
            }
          }
        } else {
          let queryVector = null;
          if (mode !== 'lexical') {
            queryVector = await embeddingProvider.embedQuery(primaryQuery);
          }
          chunks = await vectorStore.hybridSearch(primaryQuery, queryVector, {
            mode,
            filters: mergedFilters,
            finalTopK: config.retrievalFinalTopK,
          });
        }
      } catch (dbErr) {
        if (!Array.isArray(state.privateNoteCandidates) || state.privateNoteCandidates.length === 0) {
          throw dbErr;
        }
      }

      // Merge any tenant-scoped offline private note candidates when running without DB or alongside PG
      if (Array.isArray(state.privateNoteCandidates) && state.privateNoteCandidates.length > 0) {
        const seen = new Set(chunks.map((c) => c.citationId));
        for (const priv of state.privateNoteCandidates) {
          if (!seen.has(priv.citationId)) {
            chunks.push(priv);
            seen.add(priv.citationId);
          }
        }
        chunks = chunks
          .sort((a, b) => Number(b.finalScore || 0) - Number(a.finalScore || 0))
          .slice(0, config.retrievalFinalTopK);
      }

      const contextText = buildAgentContext({
        problemStatement: state.userQuery,
        constraints: state.queryPlan?.constraints || [],
        language: state.language,
        retrievedChunks: chunks,
        conversationSummary: state.conversationSummary,
        learnerProfileText: state.learnerProfileText,
      });

      logAgentAction({
        traceId: state.traceId,
        agent: 'RetrievalAgent',
        tool: 'HybridSearch',
        input: primaryQuery.slice(0, 120),
        output: `Retrieved ${chunks.length} chunks (${state.retrievalMode || 'hybrid'})`,
        durationMs: Date.now() - start,
      });
      emitStep(state.traceId, 'retrievalAgent', { chunkCount: chunks.length });

      return {
        retrievedChunks: chunks,
        retrievedContext: contextText,
        citations: chunks.map((c) => ({
          citationId: c.citationId,
          title: c.title,
          heading: c.heading,
          score: c.finalScore,
          sourceUrl: c.sourceUrl,
        })),
        agentTrace: [{ node: 'retrievalAgent', durationMs: Date.now() - start, status: 'SUCCESS', chunkCount: chunks.length }],
      };
    } catch (err) {
      logger.warn({ event: 'retrieval_agent_failed', traceId: state.traceId, error: err.message });
      emitStep(state.traceId, 'retrievalAgent', { chunkCount: 0, warning: err.message });
      return {
        retrievedChunks: [],
        retrievedContext: '',
        agentTrace: [{ node: 'retrievalAgent', durationMs: Date.now() - start, status: 'DEGRADED', error: err.message }],
      };
    }
  }

  // 4. DSA Problem-Solving Agent Node
  async function problemSolverNode(state) {
    const start = Date.now();
    emitStart(state.traceId, 'problemSolver', 'Developing algorithmic approach');
    const budgetErr = checkBudgetExceeded(state);
    if (budgetErr) {
      return {
        problemSolution: {
          recognizedPatterns: [],
          approachSummary: budgetErr,
          alternativeApproaches: [],
          pseudocode: '',
          implementation: '',
          timeComplexity: '',
          spaceComplexity: '',
          progressiveHints: [],
          edgeCases: [],
        },
        agentTrace: [{ node: 'problemSolver', durationMs: Date.now() - start, status: 'BUDGET_STOP' }],
      };
    }

    const tpl = getPromptTemplate('problem_solver');
    const context = buildAgentContext({
      problemStatement: state.userQuery,
      constraints: state.queryPlan?.constraints || [],
      language: state.language || 'python',
      retrievedChunks: state.retrievedChunks || [],
      conversationSummary: state.conversationSummary,
      learnerProfileText: state.learnerProfileText,
    });

    const res = await llm.generateStructured({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `${context}\n\nTarget Language: ${state.language || 'python'}\nHint-First Mode: ${Boolean(state.hintMode)} (Reveal full solution: ${Boolean(state.revealSolution)})`,
            },
          ],
        },
      ],
      systemInstruction: tpl.system,
      schema: ProblemSolutionSchema,
      requiredFields: ['approachSummary', 'timeComplexity', 'spaceComplexity', 'progressiveHints'],
      maxOutputTokens: 1300,
      traceId: state.traceId,
      fallbackValue: {
        recognizedPatterns: state.queryPlan?.topics || [],
        approachSummary:
          'The AI model could not give a full answer right now (it may be busy, not configured, or its reply was unusable). Here is a short starting point; please try again in a moment.',
        alternativeApproaches: [],
        pseudocode: '',
        implementation: '',
        timeComplexity: 'Pending analysis',
        spaceComplexity: 'Pending analysis',
        progressiveHints: ['Identify the core invariant and constraint bounds first.'],
        edgeCases: generateConstraintEdgeCases(state.queryPlan?.constraints || []),
      },
    });

    logAgentAction({
      traceId: state.traceId,
      agent: 'ProblemSolver',
      tool: 'SolveDSA',
      input: state.userQuery.slice(0, 120),
      output: (res.data.recognizedPatterns || []).join(', '),
      durationMs: Date.now() - start,
    });
    emitStep(state.traceId, 'problemSolver', { patterns: res.data.recognizedPatterns });

    return {
      problemSolution: res.data,
      cumulativeTokens: res.tokens,
      modelCalls: res.tokens > 0 ? 1 : 0,
      agentTrace: [{ node: 'problemSolver', durationMs: Date.now() - start, status: 'SUCCESS' }],
    };
  }

  // 5. Code Analysis & Debugging Agent Node
  async function codeAnalyzerNode(state) {
    const start = Date.now();
    const code = state.submittedCode || state.problemSolution?.implementation || '';
    if (!code.trim()) {
      return {
        agentTrace: [{ node: 'codeAnalyzer', durationMs: Date.now() - start, status: 'SKIPPED' }],
      };
    }
    emitStart(state.traceId, 'codeAnalyzer', 'Analyzing bugs & complexity');

    const budgetErr = checkBudgetExceeded(state);
    if (budgetErr) {
      return {
        codeAnalysis: {
          logicalBugs: [budgetErr],
          timeComplexity: '',
          spaceComplexity: '',
          edgeCases: [],
          optimizationTips: [],
          correctedCode: '',
        },
        agentTrace: [{ node: 'codeAnalyzer', durationMs: Date.now() - start, status: 'BUDGET_STOP' }],
      };
    }

    const tpl = getPromptTemplate('code_analyzer');
    const prompt = [
      `Language: ${state.language || 'python'}`,
      `User Request: ${wrapUntrustedBlock('query', state.userQuery)}`,
      `Submitted Code:\n${wrapUntrustedBlock('code', code)}`,
    ].join('\n\n');

    const res = await llm.generateStructured({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      systemInstruction: tpl.system,
      schema: CodeAnalysisSchema,
      requiredFields: ['timeComplexity', 'spaceComplexity'],
      maxOutputTokens: 1000,
      traceId: state.traceId,
      fallbackValue: {
        logicalBugs: [],
        timeComplexity: 'Could not evaluate statically due to upstream limit.',
        spaceComplexity: 'Could not evaluate statically due to upstream limit.',
        edgeCases: generateConstraintEdgeCases(state.queryPlan?.constraints || []),
        optimizationTips: [],
        correctedCode: '',
      },
    });

    logAgentAction({
      traceId: state.traceId,
      agent: 'CodeAnalyzer',
      tool: 'AnalyzeCode',
      input: code.slice(0, 120),
      output: `${res.data.timeComplexity} | bugs=${res.data.logicalBugs.length}`,
      durationMs: Date.now() - start,
    });
    emitStep(state.traceId, 'codeAnalyzer', { timeComplexity: res.data.timeComplexity });

    return {
      codeAnalysis: res.data,
      cumulativeTokens: res.tokens,
      modelCalls: res.tokens > 0 ? 1 : 0,
      agentTrace: [{ node: 'codeAnalyzer', durationMs: Date.now() - start, status: 'SUCCESS' }],
    };
  }

  // 6. Validation Agent Node (Static Consistency + Grounding + Isolated Sandbox Execution)
  async function validatorNode(state) {
    const start = Date.now();
    emitStart(state.traceId, 'validator', 'Validating correctness & complexity');
    const notes = [];
    const codeToValidate = state.submittedCode || state.problemSolution?.implementation || '';

    const timeComplexity = state.codeAnalysis?.timeComplexity || state.problemSolution?.timeComplexity || '';
    const constraintsText = (state.queryPlan?.constraints || []).join(' ');
    if (constraintsText.includes('10^5') && /O\s*\(\s*N\s*\^\s*2|O\s*\(\s*N\s*\*\s*N/i.test(timeComplexity)) {
      notes.push('Complexity warning: O(N^2) solution may Time Limit Exceed (TLE) for N <= 10^5.');
    }

    let executionSummary = null;
    let executionStatus = 'not_run';

    if (state.executeCode && codeToValidate.trim()) {
      // Check the code that will actually run: the user's code or, if none, the AI-written solution.
      if (state.guardrailReport?.unsafeCodeForSandbox || hasRestrictedSandboxApi(codeToValidate)) {
        executionStatus = 'blocked_by_guardrail';
        notes.push('Runtime sandbox execution blocked by guardrail: restricted OS/env/network API detected in code.');
      } else {
        try {
          executionSummary = await sandboxRunner({
            code: codeToValidate,
            language: state.language || 'python',
            problemKey: state.problemKey,
            traceId: state.traceId,
          });
          executionStatus = executionSummary.executionStatus;
          if (executionSummary.staticOnly) {
            notes.push(executionSummary.message);
          }
        } catch (err) {
          executionStatus = 'error';
          notes.push(`Sandbox execution error: ${err.message}`);
        }
      }
    } else {
      notes.push('Runtime execution was not requested; validation reflects static & complexity consistency checks only.');
    }

    const validationResult = {
      staticConsistent: notes.every((n) => !n.startsWith('Complexity warning')),
      groundingChecked: true,
      executionStatus,
      notes,
      executionSummary,
    };

    emitStep(state.traceId, 'validator', { executionStatus });
    return {
      validationResult,
      agentTrace: [{ node: 'validator', durationMs: Date.now() - start, status: 'SUCCESS', executionStatus }],
    };
  }

  // 7. Response Synthesis Node
  async function synthesizerNode(state) {
    const start = Date.now();
    emitStart(state.traceId, 'synthesizer', 'Synthesizing grounded response');
    const tpl = getPromptTemplate('synthesizer');

    const context = buildAgentContext({
      problemStatement: state.userQuery,
      constraints: state.queryPlan?.constraints || [],
      language: state.language || 'python',
      retrievedChunks: state.retrievedChunks || [],
      conversationSummary: state.conversationSummary,
      learnerProfileText: state.learnerProfileText,
      toolOutputs: {
        intent: state.intentClassification?.intent,
        hintMode: Boolean(state.hintMode),
        revealSolution: Boolean(state.revealSolution),
        compareMode: Array.isArray(state.compareEntities) && state.compareEntities.length === 2,
        compareEntities: state.compareEntities || [],
        visionExtraction: state.visionExtraction,
        problemSolution: state.problemSolution,
        codeAnalysis: state.codeAnalysis,
        validationResult: state.validationResult,
      },
    });

    let answer = '';
    let tokens = 0;
    let streamedByModel = false;
    let answerSource = 'fallback';
    // Raw text the model streamed before any failure (the browser already shows its cleaned lines).
    let streamedText = '';
    // Streamed text is cleaned line by line before the browser sees it (same rules as the final answer).
    const streamScrubber = createStreamScrubber({
      retrievedChunks: state.retrievedChunks || [],
      emit: (text) => emitToken(state.traceId, text),
    });

    if (!checkBudgetExceeded(state) && config.llmAvailable) {
      const request = {
        contents: [{ role: 'user', parts: [{ text: context }] }],
        systemInstruction: tpl.system,
        maxOutputTokens: 1600,
        temperature: 0.2,
        traceId: state.traceId,
      };
      const usedStream = typeof llm.generateStream === 'function' && typeof onEvent === 'function';
      try {
        const res = usedStream
          ? await llm.generateStream({
              ...request,
              onToken: (delta) => {
                streamedText += delta;
                streamScrubber.push(delta);
              },
            })
          : await llm.generate(request);
        answer = neutralizePromptInjection(res.text);
        streamedByModel = Boolean(answer) && usedStream;
        tokens = res.tokens;
        if (answer) answerSource = 'model';
      } catch (err) {
        logger.warn({ event: 'synthesizer_llm_fallback', traceId: state.traceId, error: err.message, streamedChars: streamedText.length });
        // A stream can break part-way (e.g. 503 "high demand" mid-answer). Ask once more without streaming:
        // generate() retries on the next key and the fallback model. The 'complete' event then carries the
        // full answer, which replaces the partial text on screen.
        if (usedStream) {
          try {
            const retry = await llm.generate(request);
            answer = neutralizePromptInjection(retry.text);
            tokens = retry.tokens;
            if (answer) answerSource = 'model';
            logger.info({ event: 'synthesizer_stream_recovered', traceId: state.traceId, chars: answer.length });
          } catch (retryErr) {
            logger.warn({ event: 'synthesizer_retry_failed', traceId: state.traceId, error: retryErr.message });
          }
        }
        // Still nothing: keep what the model already wrote rather than swapping it for the bare source list.
        if (!answer && streamedText.trim().length >= 80) {
          answer =
            `${neutralizePromptInjection(streamedText).trim()}\n\n` +
            '> _The AI service stopped part-way through this answer. Ask again for the full answer._';
          answerSource = 'model_partial';
        }
      }
    }

    // Deterministic structured synthesis fallback if LLM is offline/rate-limited
    if (!answer) {
      const parts = [`### DSA Analysis (${state.intentClassification?.intent || 'GENERAL'})`];
      if (state.problemSolution?.approachSummary) {
        parts.push(`**Approach:** ${state.problemSolution.approachSummary}`);
      }
      if (state.hintMode && !state.revealSolution && state.problemSolution?.progressiveHints?.length) {
        parts.push(`**Progressive Hints:**\n${state.problemSolution.progressiveHints.map((h, i) => `${i + 1}. ${h}`).join('\n')}`);
      } else if (state.problemSolution?.implementation) {
        parts.push(`\`\`\`${state.language || 'python'}\n${state.problemSolution.implementation}\n\`\`\``);
      }
      if (state.codeAnalysis?.timeComplexity) {
        parts.push(`**Complexity:** Time \`${state.codeAnalysis.timeComplexity}\` | Space \`${state.codeAnalysis.spaceComplexity}\``);
      }
      if (state.retrievedChunks?.length) {
        parts.push(`**Grounded Sources:** ${state.retrievedChunks.map((c) => `[${c.citationId}]`).join(', ')}`);
      }
      if (state.validationResult?.notes?.length) {
        parts.push(`**Validation:** ${state.validationResult.notes.join(' ')}`);
      }
      answer = parts.join('\n\n');
    }

    const guardedOutput = applyOutputGuardrail({
      answer,
      retrievedChunks: state.retrievedChunks || [],
      validationResult: state.validationResult,
    });
    if (streamedByModel) {
      streamScrubber.flush();
    } else if (!streamedText) {
      emitToken(state.traceId, guardedOutput.answer);
    }
    // Otherwise part of a broken stream is on screen already; do not append a second answer after it.
    // The 'complete' event carries the final answer, which the browser shows in its place.
    answer = guardedOutput.answer;
    const citationAudit = guardedOutput.citationAudit;
    const updatedHistory = [
      ...(state.history || []).slice(-8),
      { role: 'user', parts: [{ text: state.userQuery }] },
      { role: 'model', parts: [{ text: answer }] },
    ];

    // Update conversation summary concisely without growing history unboundedly
    const nextSummary = `Recent topics: ${(state.queryPlan?.topics || []).join(', ') || 'DSA'}. Last query: ${state.userQuery.slice(0, 140)}`;

    await checkpointer.ensureConversation({
      conversationId: state.threadId,
      userId: state.userId || 'anonymous',
      mode: state.hintMode ? 'hint_first' : 'standard',
      preferredLanguage: state.language || 'python',
      title: String(state.userQuery || 'DSA Session').slice(0, 80),
    });
    await checkpointer.recordTurn({
      conversationId: state.threadId,
      traceId: state.traceId,
      role: 'user',
      content: state.userQuery,
      intent: state.intentClassification?.intent,
    });
    await checkpointer.recordTurn({
      conversationId: state.threadId,
      traceId: state.traceId,
      role: 'assistant',
      content: answer,
      intent: state.intentClassification?.intent,
      citations: state.citations || [],
      metadata: { citationAudit, guardrailFlags: guardedOutput.guardrailFlags },
    });
    await checkpointer.saveCheckpoint({
      threadId: state.threadId,
      userId: state.userId || 'anonymous',
      statePayload: {
        summary: nextSummary,
        lastIntent: state.intentClassification?.intent,
        language: state.language,
      },
      metadata: { traceId: state.traceId },
    });

    emitStep(state.traceId, 'synthesizer', {
      citationAudit,
      guardrailFlags: guardedOutput.guardrailFlags,
    });
    return {
      finalAnswer: answer,
      answerSource,
      history: updatedHistory,
      conversationSummary: nextSummary,
      cumulativeTokens: tokens,
      modelCalls: tokens > 0 ? 1 : 0,
      guardrailReport: {
        ...(state.guardrailReport || { allowed: true }),
        outputFlags: guardedOutput.guardrailFlags,
      },
      validationResult: {
        ...(state.validationResult || {}),
        groundingChecked: true,
        citationAudit,
      },
      agentTrace: [{ node: 'synthesizer', durationMs: Date.now() - start, status: 'SUCCESS' }],
    };
  }

  // Conditional Routing Functions
  function routeAfterPlanner(state) {
    const intent = state.intentClassification || {};
    if (intent.needsRetrieval && intent.needsCodeAnalysis && !intent.needsProblemSolver) {
      return ['retrievalAgent', 'codeAnalyzer']; // Parallel execution
    }
    if (intent.needsRetrieval) return 'retrievalAgent';
    if (intent.needsCodeAnalysis) return 'codeAnalyzer';
    if (intent.needsProblemSolver) return 'problemSolver';
    return 'synthesizer';
  }

  function routeAfterRetrieval(state) {
    const intent = state.intentClassification || {};
    if (intent.needsProblemSolver) return 'problemSolver';
    // When !needsProblemSolver && needsCodeAnalysis, routeAfterPlanner already fanned out
    // ['retrievalAgent', 'codeAnalyzer'] in parallel, so go straight to validator/synthesizer.
    if (intent.needsValidation || state.executeCode) return 'validator';
    return 'synthesizer';
  }

  function routeAfterProblemSolver(state) {
    const intent = state.intentClassification || {};
    if (intent.needsCodeAnalysis && !state.codeAnalysis) return 'codeAnalyzer';
    if (intent.needsValidation || state.executeCode) return 'validator';
    return 'synthesizer';
  }

  function routeAfterCodeAnalyzer(state) {
    const intent = state.intentClassification || {};
    if (intent.needsValidation || state.executeCode) return 'validator';
    return 'synthesizer';
  }

  function routeAfterGuardrail(state) {
    if (state.guardrailReport?.allowed === false) return END;
    if (state.imageAttachment?.dataBase64) return 'visionExtractor';
    return 'intentClassifier';
  }

  const workflow = new StateGraph(SwarmState)
    .addNode('inputGuardrail', inputGuardrailNode)
    .addNode('visionExtractor', visionExtractorNode)
    .addNode('intentClassifier', intentClassifierNode)
    .addNode('queryPlanner', queryPlannerNode)
    .addNode('retrievalAgent', retrievalAgentNode)
    .addNode('problemSolver', problemSolverNode)
    .addNode('codeAnalyzer', codeAnalyzerNode)
    .addNode('validator', validatorNode)
    .addNode('synthesizer', synthesizerNode)
    .addEdge(START, 'inputGuardrail')
    .addConditionalEdges('inputGuardrail', routeAfterGuardrail, ['visionExtractor', 'intentClassifier', END])
    .addEdge('visionExtractor', 'intentClassifier')
    .addEdge('intentClassifier', 'queryPlanner')
    .addConditionalEdges('queryPlanner', routeAfterPlanner, [
      'retrievalAgent',
      'codeAnalyzer',
      'problemSolver',
      'synthesizer',
    ])
    .addConditionalEdges('retrievalAgent', routeAfterRetrieval, [
      'problemSolver',
      'validator',
      'synthesizer',
    ])
    .addConditionalEdges('problemSolver', routeAfterProblemSolver, ['codeAnalyzer', 'validator', 'synthesizer'])
    .addConditionalEdges('codeAnalyzer', routeAfterCodeAnalyzer, ['validator', 'synthesizer'])
    .addEdge('validator', 'synthesizer')
    .addEdge('synthesizer', END);

  // compile() ignores recursionLimit: it is a run-time setting, so bind it to every run of the graph.
  return workflow.compile().withConfig({ recursionLimit: config.recursionLimit });
}

export const multiAgentSwarmApp = createMultiAgentSwarm();
