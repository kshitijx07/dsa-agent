import { z } from 'zod';

export const IntentEnum = z.enum([
  'CONCEPTUAL_DSA',
  'PROBLEM_SOLVING',
  'CODE_ANALYSIS',
  'DEBUGGING',
  'PROBLEM_LOOKUP',
  'MULTI_CAPABILITY',
]);

export const LanguageEnum = z.enum(['cpp', 'java', 'python', 'javascript', 'agnostic']);

export const IntentClassificationSchema = z.object({
  intent: IntentEnum.default('CONCEPTUAL_DSA'),
  needsRetrieval: z.boolean().default(true),
  needsProblemSolver: z.boolean().default(false),
  needsCodeAnalysis: z.boolean().default(false),
  needsValidation: z.boolean().default(false),
  confidence: z.number().min(0).max(1).default(0.8),
  reason: z.string().default(''),
});

export const QueryPlanSchema = z.object({
  problemSummary: z.string().default(''),
  constraints: z.array(z.string()).default([]),
  inputCharacteristics: z.string().default(''),
  targetLanguage: LanguageEnum.default('python'),
  topics: z.array(z.string()).default([]),
  retrievalQueries: z.array(z.string()).min(1).max(3),
  outputFormat: z.enum(['explanation', 'hints', 'full_solution', 'code_review']).default('explanation'),
});

export const ProblemSolutionSchema = z.object({
  recognizedPatterns: z.array(z.string()).default([]),
  approachSummary: z.string().default(''),
  alternativeApproaches: z.array(z.string()).default([]),
  pseudocode: z.string().default(''),
  implementation: z.string().default(''),
  timeComplexity: z.string().default(''),
  spaceComplexity: z.string().default(''),
  progressiveHints: z.array(z.string()).default([]),
  edgeCases: z.array(z.string()).default([]),
});

export const CodeAnalysisSchema = z.object({
  logicalBugs: z.array(z.string()).default([]),
  timeComplexity: z.string().default(''),
  spaceComplexity: z.string().default(''),
  edgeCases: z.array(z.string()).default([]),
  optimizationTips: z.array(z.string()).default([]),
  correctedCode: z.string().default(''),
});

export const ValidationResultSchema = z.object({
  staticConsistent: z.boolean().default(true),
  groundingChecked: z.boolean().default(true),
  executionStatus: z
    .enum([
      'not_run',
      'passed',
      'failed',
      'error',
      'disabled',
      'timeout',
      'no_tests',
      'compile_error',
      'blocked_by_guardrail',
    ])
    .default('not_run'),
  notes: z.array(z.string()).default([]),
  executionSummary: z.any().nullable().default(null),
});

export const VisionExtractionSchema = z.object({
  extractedProblem: z.string().default(''),
  dataStructureType: z.string().default('unknown'),
  nodesOrDimensions: z.string().default(''),
  constraints: z.array(z.string()).default([]),
  recurrenceOrRelations: z.string().default(''),
  suggestedTopics: z.array(z.string()).default([]),
  retrievalQueries: z.array(z.string()).min(1).max(3).default(['data structures algorithms']),
});

export const RagJudgeSchema = z.object({
  contextRelevanceScore: z.number().min(1).max(5).default(3),
  faithfulnessScore: z.number().min(1).max(5).default(3),
  reasoning: z.string().default(''),
});

export const MicroQuizSchema = z.object({
  topic: z.string().default('algorithms'),
  questionType: z.enum(['bug_hunt', 'conceptual_mcq']).default('conceptual_mcq'),
  prompt: z.string().min(5),
  codeSnippet: z.string().optional().default(''),
  options: z.array(z.string()).min(2).max(5),
  correctIndex: z.number().int().min(0).max(4).default(0),
  explanation: z.string().default(''),
  citationIds: z.array(z.string()).optional().default([]),
});

export const EditorialSliceSchema = z.object({
  matchedStepTitle: z.string().default('Key Invariant'),
  missingLemmaHint: z.string().default(''),
  relevantExcerpt: z.string().default(''),
  nextMicroAction: z.string().default(''),
});

/**
 * Extracts citation markers like [seed-dsa-pdf:chk-0-abcd] and checks against retrieved chunks.
 */
export function verifyCitations(answerText, retrievedChunks = []) {
  const validIds = new Set(retrievedChunks.map((c) => c.citationId).filter(Boolean));
  const matches = Array.from(String(answerText || '').matchAll(/\[([a-zA-Z0-9_.:-]+:[a-zA-Z0-9_.:-]+)\]/g));
  const cited = [];
  const fabricated = [];

  for (const m of matches) {
    const id = m[1];
    if (validIds.has(id)) {
      if (!cited.includes(id)) cited.push(id);
    } else if (!fabricated.includes(id)) {
      fabricated.push(id);
    }
  }

  return {
    citedIds: cited,
    fabricatedIds: fabricated,
    hasValidCitations: cited.length > 0,
    isGrounded: fabricated.length === 0,
  };
}
