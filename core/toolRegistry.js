import { z } from 'zod';
import { sanitizeText } from '../backend/middleware/sanitizer.js';
import { evaluateInputGuardrail } from '../prompts/guardrails.js';

/**
 * The single list of tools. The MCP server (external clients such as an editor) and the in-app Coach
 * both call tools through callTool(), so they run exactly the same code with the same checks.
 *
 * A tool is { name, description, jsonSchema (shown to MCP clients), input (zod), output (zod), run }.
 * run(args, ctx) gets ctx = { service, userId, traceId }. userId always comes from the caller's login
 * (or MCP_USER_ID for the local MCP server), never from the tool arguments.
 */
const LANGS = ['cpp', 'java', 'python', 'javascript'];

const TOOLS = [
  {
    name: 'query_dsa_knowledge_base',
    description: 'Hybrid dense+lexical (pgvector + FTS + RRF) search against indexed DSA textbook, notes, and problem metadata.',
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'DSA concept, algorithm, or problem query' },
        topK: { type: 'number', description: 'Number of chunks (1-20, default 5)' },
        mode: { type: 'string', enum: ['hybrid', 'dense', 'lexical'], description: 'Retrieval mode' },
        focusTopics: {
          type: 'array',
          items: { type: 'string' },
          description: 'Topic tags (e.g. binary-search). Keeps only textbook passages that name one of them, and reports whether the textbook covers the topic at all.',
        },
      },
      required: ['query'],
    },
    input: z.object({
      query: z.string().min(1).max(8000),
      topK: z.number().int().min(1).max(20).optional().default(5),
      mode: z.enum(['hybrid', 'dense', 'lexical']).optional().default('hybrid'),
      focusTopics: z.array(z.string().min(1).max(60)).max(8).optional().default([]),
    }),
    output: z.object({ query: z.string(), mode: z.string(), matches: z.array(z.any()), coverage: z.string().optional() }),
    run: (a, ctx) =>
      ctx.service.queryKnowledgeBase({
        query: sanitizeText(a.query),
        topK: a.topK,
        mode: a.mode,
        focusTopics: a.focusTopics,
        userId: ctx.userId,
        traceId: ctx.traceId,
      }),
  },
  {
    name: 'search_dsa_problems',
    description: 'Search curated & imported DSA problems by keyword, difficulty, and topic.',
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
        topic: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    input: z.object({
      query: z.string().max(300).optional().default(''),
      difficulty: z.enum(['easy', 'medium', 'hard', '']).optional().default(''),
      topic: z.string().max(100).optional().default(''),
      limit: z.number().int().min(1).max(50).optional().default(10),
    }),
    output: z.object({ problems: z.array(z.any()) }),
    run: async (a, ctx) => ({ problems: await ctx.service.searchProblems(a) }),
  },
  {
    name: 'get_problem_context',
    description: 'Retrieve full problem statement, constraints, deterministic test cases, and related RAG knowledge chunks.',
    jsonSchema: { type: 'object', properties: { problemKey: { type: 'string' } }, required: ['problemKey'] },
    input: z.object({ problemKey: z.string().min(1).max(120) }),
    output: z.object({ problem: z.any(), relatedKnowledge: z.array(z.any()) }),
    run: (a, ctx) => ctx.service.getProblemContext({ problemKey: a.problemKey, userId: ctx.userId }),
  },
  {
    name: 'analyze_algorithm_complexity',
    description: 'Evaluate Big-O time/space complexity, edge cases, and optimization paths for an algorithm or snippet.',
    jsonSchema: {
      type: 'object',
      properties: {
        codeOrDescription: { type: 'string' },
        language: { type: 'string', enum: [...LANGS, 'agnostic'] },
      },
      required: ['codeOrDescription'],
    },
    input: z.object({
      codeOrDescription: z.string().min(1).max(8000),
      language: z.enum([...LANGS, 'agnostic']).optional().default('python'),
    }),
    output: z.object({ language: z.string(), analysis: z.any() }),
    run: (a, ctx) =>
      ctx.service.analyzeCode({ codeOrDescription: sanitizeText(a.codeOrDescription), language: a.language, traceId: ctx.traceId }),
  },
  {
    name: 'analyze_code',
    description: 'Debug and analyze submitted code for logical bugs, edge cases, and complexity.',
    jsonSchema: {
      type: 'object',
      properties: { code: { type: 'string' }, language: { type: 'string', enum: LANGS } },
      required: ['code'],
    },
    input: z.object({
      code: z.string().min(1).max(12000),
      language: z.enum(LANGS).optional().default('python'),
    }),
    output: z.object({ language: z.string(), analysis: z.any() }),
    run: (a, ctx) =>
      ctx.service.analyzeCode({ codeOrDescription: sanitizeText(a.code), language: a.language, traceId: ctx.traceId }),
  },
  {
    name: 'generate_progressive_hints',
    description: 'Return progressive hint-first guidance without revealing the full implementation.',
    jsonSchema: {
      type: 'object',
      properties: {
        problemStatement: { type: 'string' },
        problemKey: { type: 'string' },
        hintLevel: { type: 'number', description: 'Hint tier 1..3' },
        language: { type: 'string', enum: LANGS },
      },
    },
    input: z.object({
      problemStatement: z.string().max(4000).optional().default(''),
      problemKey: z.string().max(120).optional().nullable().default(null),
      hintLevel: z.number().int().min(1).max(3).optional().default(1),
      language: z.enum(LANGS).optional().default('python'),
    }),
    output: z.object({ hintLevel: z.number(), hints: z.array(z.string()) }),
    run: (a, ctx) =>
      ctx.service.generateProgressiveHints({
        problemStatement: sanitizeText(a.problemStatement),
        problemKey: a.problemKey,
        hintLevel: a.hintLevel,
        language: a.language,
        userId: ctx.userId,
        traceId: ctx.traceId,
      }),
  },
  {
    name: 'validate_solution',
    description: 'Validate submitted code via isolated ephemeral Docker sandbox when enabled, or report static-only policy.',
    jsonSchema: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        language: { type: 'string', enum: LANGS },
        problemKey: { type: 'string' },
        execute: { type: 'boolean' },
      },
      required: ['code', 'language'],
    },
    input: z.object({
      code: z.string().min(1).max(12000),
      language: z.enum(LANGS),
      problemKey: z.string().max(120).optional().nullable().default(null),
      execute: z.boolean().optional().default(true),
    }),
    output: z.object({ executed: z.boolean(), executionStatus: z.string(), language: z.string() }),
    run: (a, ctx) =>
      ctx.service.validateSolution({
        code: a.code,
        language: a.language,
        problemKey: a.problemKey,
        execute: a.execute,
        userId: ctx.userId,
        traceId: ctx.traceId,
      }),
  },
  // --- Personal tools: retrieval over the caller's own data (never shared, never another user's). ---
  {
    name: 'find_my_past_solutions',
    personal: true,
    description: 'Search YOUR own past accepted or saved solutions for ones similar to a problem or idea (private to you).',
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Problem statement, title, or technique' },
        topK: { type: 'number', description: 'How many to return (1-5, default 3)' },
      },
      required: ['query'],
    },
    input: z.object({ query: z.string().min(1).max(4000), topK: z.number().int().min(1).max(5).optional().default(3) }),
    output: z.object({ matches: z.array(z.any()) }),
    run: async (a, ctx) => {
      const res = await ctx.service.queryKnowledgeBase({
        query: sanitizeText(a.query),
        topK: a.topK,
        userId: ctx.userId,
        filters: { visibility: 'private', docType: 'submission' },
        traceId: ctx.traceId,
      });
      return { matches: res.matches || [] };
    },
  },
  {
    name: 'search_my_notes',
    personal: true,
    description: 'Search YOUR uploaded notes, cheat sheets, synced GitHub files and saved lessons (private to you), not the shared textbook.',
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Concept, technique, or question' },
        topK: { type: 'number', description: 'How many to return (1-5, default 3)' },
      },
      required: ['query'],
    },
    input: z.object({ query: z.string().min(1).max(4000), topK: z.number().int().min(1).max(5).optional().default(3) }),
    output: z.object({ matches: z.array(z.any()) }),
    run: async (a, ctx) => {
      const res = await ctx.service.queryKnowledgeBase({
        query: sanitizeText(a.query),
        topK: a.topK + 3, // past solutions are filtered out below
        userId: ctx.userId,
        filters: { visibility: 'private' },
        traceId: ctx.traceId,
      });
      return { matches: (res.matches || []).filter((m) => m.docType !== 'submission').slice(0, a.topK) };
    },
  },
  {
    name: 'get_my_learning_profile',
    personal: true,
    description: 'YOUR learning memory: weak topics, bug types you repeat, and topics due for review.',
    jsonSchema: { type: 'object', properties: {} },
    input: z.object({}),
    output: z.object({ weakTopics: z.array(z.any()), dueReviews: z.array(z.any()), recurringBugs: z.array(z.any()) }),
    run: async (_a, ctx) => {
      const p = await ctx.service.getLearnerMemory(ctx.userId);
      return {
        weakTopics: p.weakTopics || [],
        dueReviews: p.dueReviews || [],
        recurringBugs: p.recurringBugs || [],
        summaryText: p.summaryText || '',
      };
    },
  },
  {
    name: 'coach_my_attempt',
    personal: true,
    description:
      'Coach YOUR attempt at a problem in one go: runs the tests, finds the bug and complexity, checks your past solutions, notes and repeated mistakes, cites the textbook, and schedules your review. Gives the missing idea, not the full solution.',
    jsonSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Your attempt' },
        language: { type: 'string', enum: LANGS },
        problemKey: { type: 'string', description: 'Catalog problem key (see search_dsa_problems), if any' },
        problemStatement: { type: 'string', description: 'The problem text, when there is no problemKey' },
        revealSolution: { type: 'boolean', description: 'Also include a corrected solution (default false)' },
      },
      required: ['code', 'language'],
    },
    input: z.object({
      code: z.string().min(1).max(12000),
      language: z.enum(LANGS),
      problemKey: z.string().max(120).optional().nullable().default(null),
      problemStatement: z.string().max(8000).optional().default(''),
      revealSolution: z.boolean().optional().default(false),
    }),
    output: z.object({ report: z.any(), trail: z.array(z.any()) }),
    run: (a, ctx) => ctx.service.coachAttempt({ ...a, userId: ctx.userId, traceId: ctx.traceId }),
  },
  {
    name: 'brief_me_on_problem',
    description:
      'Brief me BEFORE I code: finds the pattern in the textbook, what YOUR notes, saved lessons and past solutions say about it, the mistakes you repeat, and a short solve path with sources. Works without a login from the textbook alone.',
    jsonSchema: {
      type: 'object',
      properties: {
        problemKey: { type: 'string', description: 'Catalog problem key (see search_dsa_problems), if any' },
        problemStatement: { type: 'string', description: 'The problem text, when there is no problemKey' },
        language: { type: 'string', enum: LANGS },
        revealSolution: { type: 'boolean', description: 'Allow code in the steps (default false)' },
      },
    },
    input: z.object({
      problemKey: z.string().max(120).optional().nullable().default(null),
      problemStatement: z.string().max(8000).optional().default(''),
      language: z.enum(LANGS).optional().default('python'),
      revealSolution: z.boolean().optional().default(false),
    }),
    output: z.object({ brief: z.any(), trail: z.array(z.any()) }),
    run: (a, ctx) => ctx.service.briefProblem({ ...a, userId: ctx.userId, traceId: ctx.traceId }),
  },
  {
    name: 'find_my_similar_mistakes',
    personal: true,
    description:
      'Find YOUR past attempts on other problems that went wrong the same way (same bug type) or on the same topic, by similarity over your own code. Each comes with what fixed it then: your saved lesson or a later passing attempt.',
    jsonSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Your current code, if any' },
        problemKey: { type: 'string', description: 'The problem you are on; attempts on it are left out' },
        bugTypes: { type: 'array', items: { type: 'string' }, description: 'Bug types found in the current attempt, e.g. off_by_one' },
        query: { type: 'string', description: 'Extra words: topic, technique or symptom' },
        topK: { type: 'number', description: 'How many to return (1-5, default 2)' },
      },
    },
    input: z.object({
      code: z.string().max(12000).optional().default(''),
      problemKey: z.string().max(120).optional().nullable().default(null),
      bugTypes: z.array(z.string().max(60)).max(10).optional().default([]),
      query: z.string().max(2000).optional().default(''),
      topK: z.number().int().min(1).max(5).optional().default(2),
    }),
    output: z.object({ matches: z.array(z.any()) }),
    run: (a, ctx) =>
      ctx.service.findSimilarMistakes({
        userId: ctx.userId,
        code: a.code,
        problemKey: a.problemKey,
        bugTypes: a.bugTypes,
        query: sanitizeText(a.query),
        topK: a.topK,
      }),
  },
  {
    name: 'build_my_revision_pack',
    personal: true,
    description:
      'Build YOUR revision pack: the topics due for review, weak or recently got wrong, each with flashcards from your own saved lesson and past wrong code, plus a textbook passage only when the textbook covers the topic.',
    jsonSchema: { type: 'object', properties: {} },
    input: z.object({}),
    output: z.object({ topics: z.array(z.any()) }),
    run: (_a, ctx) => ctx.service.buildRevisionPack({ userId: ctx.userId, traceId: ctx.traceId }),
  },
  {
    name: 'advise_company_prep',
    personal: true,
    description:
      'Run the Company Preparation Guide Agent for a target company (google, amazon, meta, microsoft, apple, atlassian, uber, stripe) using YOUR weak topics, past solutions, and textbook context. Depth scales with your subscription tier.',
    jsonSchema: {
      type: 'object',
      properties: {
        companySlug: { type: 'string', description: 'Company slug (e.g. google, amazon, meta, microsoft, apple, atlassian, uber, stripe)' },
        goal: { type: 'string', description: 'Optional preparation goal or interview date focus' },
        daysAvailable: { type: 'number', description: 'Days until interview (1-30, default 7)' },
      },
      required: ['companySlug'],
    },
    input: z.object({
      companySlug: z.string().min(2).max(60),
      goal: z.string().max(600).optional().default(''),
      daysAvailable: z.number().int().min(1).max(30).optional().default(7),
    }),
    output: z.object({ guide: z.any(), trail: z.array(z.any()) }),
    run: (a, ctx) =>
      ctx.service.adviseCompanyPrep({
        user: ctx.user || { id: ctx.userId, role: ctx.role || 'user', planTier: ctx.planTier || 'free' },
        companySlug: a.companySlug,
        goal: sanitizeText(a.goal),
        daysAvailable: a.daysAvailable,
        traceId: ctx.traceId,
      }),
  },
  {
    name: 'get_cheat_sheet',
    description:
      'Fetch a curated DSA pattern or company-specific cheat sheet (Markdown + complexity table) respecting the caller plan tier.',
    jsonSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Cheat sheet slug (e.g. arrays-two-pointers-window, binary-search-invariants)' },
      },
      required: ['slug'],
    },
    input: z.object({ slug: z.string().min(2).max(120) }),
    output: z.object({ slug: z.string(), title: z.string(), contentMd: z.string() }),
    run: (a, ctx) =>
      ctx.service.getCheatSheet({
        slug: a.slug,
        user: ctx.user || { id: ctx.userId, role: ctx.role || 'user', planTier: ctx.planTier || 'free' },
      }),
  },
];

export const TOOL_REGISTRY = Object.freeze(TOOLS.map((t) => Object.freeze(t)));

export function getTool(name) {
  return TOOL_REGISTRY.find((t) => t.name === name) || null;
}

const toolError = (message, code, extra = {}) => Object.assign(new Error(message), { code, ...extra });

/**
 * Runs one tool: allow-list, input validation, prompt-injection guardrail, the tool itself, output check.
 * Returns { result, parsedArgs }. Throws ZodError for bad input, or an Error with code FORBIDDEN_TOOL,
 * BLOCKED_BY_GUARDRAIL or SIGN_IN_NEEDED.
 */
export async function callTool(name, args, ctx) {
  const tool = getTool(name);
  if (!tool) throw toolError(`Tool '${name}' is not permitted by MCP Safety Policy.`, 'FORBIDDEN_TOOL');
  const parsedArgs = tool.input.parse(args || {});

  const textToInspect = [parsedArgs.query, parsedArgs.codeOrDescription, parsedArgs.code, parsedArgs.problemStatement, parsedArgs.goal]
    .filter(Boolean)
    .join('\n');
  const guard = evaluateInputGuardrail({ query: textToInspect, submittedCode: parsedArgs.code || '' });
  if (!guard.allowed) {
    throw toolError(guard.safeMessage, 'BLOCKED_BY_GUARDRAIL', { blockedReason: guard.blockedReason, parsedArgs });
  }

  const userId = ctx?.userId || 'anonymous';
  if (tool.personal && userId === 'anonymous') {
    throw toolError(
      `'${name}' uses your own notes and history: sign in (or set MCP_USER_ID for the local MCP server).`,
      'SIGN_IN_NEEDED'
    );
  }

  const result = await tool.run(parsedArgs, { ...ctx, userId });
  tool.output.passthrough().parse(result);
  return { result, parsedArgs };
}
