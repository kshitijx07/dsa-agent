import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// The synthesizer only calls the model when an API key is configured. Config is frozen at import time,
// so set a dummy key before loading the graph. No real model is ever called: every test injects a fake.
process.env.GEMINI_API_KEY ||= 'test-dummy-key-not-real';
const { createMultiAgentSwarm } = await import('../../core/multiAgentGraph.js');
const guardrails = await import('../../prompts/guardrails.js');

const FAKE_GOOGLE_KEY = 'AIza' + 'Q'.repeat(35);
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXZhbHVl';
const CHUNK = {
  id: 'c1',
  chunkKey: 'chk-0',
  citationId: 'seed:chk-0',
  title: 'DSA Reference',
  heading: 'BST',
  content: 'BST search is O(log N) on average.',
  parentContent: '',
  finalScore: 0.9,
  rrfScore: 0.03,
};

function fakeDeps({ streamParts = null, failStream = false } = {}) {
  const llm = {
    async generate() {
      return { text: 'mock', tokens: 1, model: 'mock' };
    },
    async generateStructured({ schema, fallbackValue }) {
      return { data: schema.parse(fallbackValue || {}), tokens: 1, model: 'mock' };
    },
    async generateStream({ onToken }) {
      if (failStream) throw new Error('model offline');
      for (const p of streamParts) onToken(p);
      return { text: streamParts.join(''), tokens: 10, model: 'mock' };
    },
  };
  return {
    llmHarness: llm,
    vectorStore: { async hybridSearch() { return [CHUNK]; }, async getStats() { return {}; } },
    embeddingProvider: { async embedQuery() { return new Array(768).fill(0.01); } },
    checkpointer: {
      async ensureConversation() {},
      async loadLatestCheckpoint() { return null; },
      async saveCheckpoint() { return 'ckpt'; },
      async recordTurn() {},
    },
  };
}

async function runAndCollect(depsOpts) {
  const streamed = [];
  const swarm = createMultiAgentSwarm({
    ...fakeDeps(depsOpts),
    onEvent: (e) => {
      if (e.type === 'token') streamed.push(e.delta);
    },
  });
  const result = await swarm.invoke({
    userQuery: 'Explain binary search tree search complexity',
    language: 'python',
    threadId: 't-phase3',
    userId: 'u-phase3',
    traceId: 'tr-phase3',
  });
  return { streamed: streamed.join(''), pieces: streamed, result };
}

describe('Fix 3.1: streamed answer is cleaned before it reaches the browser', () => {
  it('a secret split across chunks, a Bearer token, an email and a fake citation never stream', async () => {
    const { streamed, result } = await runAndCollect({
      streamParts: [
        'BST search is fast [seed:chk-0], see also [fake:chk-99].\n',
        'Key: ',
        FAKE_GOOGLE_KEY.slice(0, 17),
        FAKE_GOOGLE_KEY.slice(17),
        '\nAuth header: Bearer ',
        FAKE_JWT.slice(0, 30),
        FAKE_JWT.slice(30),
        '\nMail me at someone@example.com',
        ' anytime.',
      ],
    });
    assert.ok(!streamed.includes(FAKE_GOOGLE_KEY), 'API key streamed');
    assert.ok(!streamed.includes(FAKE_GOOGLE_KEY.slice(0, 17)), 'start of API key streamed');
    assert.ok(!streamed.includes(FAKE_JWT.slice(0, 30)), 'JWT streamed');
    assert.ok(!streamed.includes('someone@example.com'), 'email streamed');
    assert.ok(!streamed.includes('[fake:chk-99]'), 'fabricated citation streamed');
    assert.ok(streamed.includes('[seed:chk-0]'), 'real citation must be kept');
    assert.ok(streamed.includes('anytime.'), 'the last line must be flushed at the end');
    // What the user watched being typed matches what is saved.
    assert.equal(streamed.trim(), result.finalAnswer.trim());
  });

  it('the offline fallback answer is cleaned before it streams', async () => {
    const leakyHint = `Use the key ${FAKE_GOOGLE_KEY} to debug`;
    const streamed = [];
    const deps = fakeDeps({ failStream: true });
    deps.llmHarness.generateStructured = async ({ schema, fallbackValue }) => ({
      data: schema.parse({ ...(fallbackValue || {}), approachSummary: leakyHint }),
      tokens: 1,
      model: 'mock',
    });
    const swarm = createMultiAgentSwarm({ ...deps, onEvent: (e) => e.type === 'token' && streamed.push(e.delta) });
    await swarm.invoke({
      userQuery: 'Solve two sum in python',
      language: 'python',
      threadId: 't2',
      userId: 'u2',
      traceId: 'tr2',
    });
    const text = streamed.join('');
    assert.ok(text.length > 0, 'fallback answer should still stream');
    assert.ok(!text.includes(FAKE_GOOGLE_KEY), 'fallback streamed a secret');
  });
});

describe('Fix 3.1: stream scrubber edge cases', () => {
  const collect = (opts = {}) => {
    const out = [];
    const s = guardrails.createStreamScrubber({ retrievedChunks: [CHUNK], emit: (t) => out.push(t), ...opts });
    return { s, out, text: () => out.join('') };
  };

  it('holds a partial line until the line is complete', () => {
    const { s, out } = collect();
    s.push('hello wor');
    assert.equal(out.length, 0);
    s.push('ld\nnext');
    assert.equal(out.join(''), 'hello world\n');
    s.flush();
    assert.equal(out.join(''), 'hello world\nnext');
  });

  it('a very long line is released at a space, never inside a "Bearer <token>" pair', () => {
    const { s, text } = collect({ maxHoldChars: 40 });
    s.push('word '.repeat(10) + 'Bearer ');
    s.push(FAKE_JWT + ' tail');
    s.flush();
    assert.ok(!text().includes(FAKE_JWT));
    assert.ok(text().includes('[REDACTED_SECRET]'));
  });

  it('a citation split across chunks is still judged as a whole', () => {
    const { s, text } = collect();
    s.push('see [fake:ch');
    s.push('k-7] and [seed:');
    s.push('chk-0]\n');
    s.flush();
    assert.equal(text(), 'see  and [seed:chk-0]\n');
  });

  it('empty input emits nothing', () => {
    const { s, out } = collect();
    s.push('');
    s.flush();
    assert.equal(out.length, 0);
  });
});

const { LLMHarness } = await import('../../prompts/llmHarness.js');
const { ProblemSolutionSchema, CodeAnalysisSchema } = await import('../../prompts/schemas.js');
const { getPromptTemplate } = await import('../../prompts/templates/index.js');

/** A real LLMHarness whose model call returns the given replies in order. */
function scriptedHarness(replies) {
  const h = new LLMHarness({ apiKeys: ['test-dummy-key-not-real'] });
  h.calls = [];
  h.generate = async (args) => {
    h.calls.push(args);
    const text = replies[Math.min(h.calls.length - 1, replies.length - 1)];
    return { text, tokens: 5, model: 'mock' };
  };
  return h;
}

const GOOD_SOLUTION = JSON.stringify({
  recognizedPatterns: ['Hash Map'],
  approachSummary: 'Store each value and look up target - x.',
  alternativeApproaches: ['Brute force O(n^2)'],
  pseudocode: 'for x in nums: ...',
  implementation: 'def solve(nums, target): ...',
  timeComplexity: 'O(n)',
  spaceComplexity: 'O(n)',
  progressiveHints: ['Think about complements', 'Use a dictionary', 'Store index'],
  edgeCases: ['empty array'],
});
const SOLVER_REQUIRED = ['approachSummary', 'timeComplexity', 'spaceComplexity', 'progressiveHints'];
const call = (h, extra = {}) =>
  h.generateStructured({
    contents: [{ role: 'user', parts: [{ text: 'Solve two sum' }] }],
    systemInstruction: 'sys',
    schema: ProblemSolutionSchema,
    requiredFields: SOLVER_REQUIRED,
    fallbackValue: { approachSummary: 'FALLBACK' },
    ...extra,
  });

describe('Fix 3.2: wrong-shaped or empty structured output is retried, then falls back', () => {
  it('wrong field names -> one corrective retry -> the good reply is used', async () => {
    const h = scriptedHarness([JSON.stringify({ approach: 'hash map', code: 'x', complexity: 'O(n)' }), GOOD_SOLUTION]);
    const res = await call(h);
    assert.equal(h.calls.length, 2);
    assert.equal(res.data.approachSummary, 'Store each value and look up target - x.');
    assert.equal(res.tokens, 10, 'tokens of both attempts are counted');
    const retryText = JSON.stringify(h.calls[1].contents);
    for (const f of SOLVER_REQUIRED) assert.ok(retryText.includes(f), `retry message names ${f}`);
  });

  it('empty object twice -> fallback, never an all-empty "valid" result', async () => {
    const h = scriptedHarness(['{}', '{}']);
    const res = await call(h);
    assert.equal(h.calls.length, 2);
    assert.equal(res.data.approachSummary, 'FALLBACK');
    assert.equal(res.model, 'fallback-heuristic');
  });

  it('empty text -> retry', async () => {
    const h = scriptedHarness(['', GOOD_SOLUTION]);
    const res = await call(h);
    assert.equal(h.calls.length, 2);
    assert.equal(res.data.timeComplexity, 'O(n)');
  });

  it('a correct first reply uses exactly one model call', async () => {
    const h = scriptedHarness([GOOD_SOLUTION]);
    await call(h);
    assert.equal(h.calls.length, 1);
  });

  it('the hints caller accepts a hints-only reply', async () => {
    const h = scriptedHarness([JSON.stringify({ progressiveHints: ['a', 'b', 'c'] })]);
    const res = await call(h, { requiredFields: ['progressiveHints'] });
    assert.equal(h.calls.length, 1);
    assert.deepEqual(res.data.progressiveHints, ['a', 'b', 'c']);
  });

  it('a model/network failure is not retried here (the harness already retries those)', async () => {
    const h = scriptedHarness([]);
    h.generate = async () => {
      h.calls.push(1);
      throw new Error('upstream 503');
    };
    const res = await call(h);
    assert.equal(h.calls.length, 1);
    assert.equal(res.data.approachSummary, 'FALLBACK');
  });

  it('the graph problem solver gets the fallback, not empty fields, when the model keeps answering wrongly', async () => {
    // Only the problem solver talks to the (badly behaving) model; other steps use their normal fallbacks.
    const h = scriptedHarness(['{"answer": "use a hash map"}']);
    const deps = fakeDeps({ streamParts: ['ok\n'] });
    const realStructured = h.generateStructured.bind(h);
    const llmHarness = {
      ...deps.llmHarness,
      generateStructured: (args) =>
        args.schema === ProblemSolutionSchema ? realStructured(args) : deps.llmHarness.generateStructured(args),
    };
    const swarm = createMultiAgentSwarm({ ...deps, llmHarness });
    const result = await swarm.invoke({
      userQuery: 'Solve two sum in python',
      language: 'python',
      threadId: 't3',
      userId: 'u3',
      traceId: 'tr3',
    });
    assert.ok(result.problemSolution, 'problem solver should run for a solve request');
    assert.ok(result.problemSolution.approachSummary.length > 0, 'approachSummary must not be empty');
    assert.ok(result.problemSolution.timeComplexity.length > 0, 'timeComplexity must not be empty');
  });
});

describe('Fix 3.2: prompts name the exact output fields', () => {
  for (const [name, schema] of [
    ['problem_solver', ProblemSolutionSchema],
    ['code_analyzer', CodeAnalysisSchema],
  ]) {
    it(`${name} prompt lists every field of its schema`, () => {
      const system = getPromptTemplate(name).system;
      for (const key of Object.keys(schema.shape)) assert.ok(system.includes(key), `${name} prompt is missing "${key}"`);
    });
  }
});

const { IntentClassificationSchema } = await import('../../prompts/schemas.js');

describe('Fix 3.3: the intent classifier rejects wrong-shaped replies too', () => {
  const INTENT_REQUIRED = ['intent', 'needsRetrieval', 'needsProblemSolver', 'needsCodeAnalysis', 'needsValidation'];
  const callIntent = (h) =>
    h.generateStructured({
      contents: [{ role: 'user', parts: [{ text: 'q' }] }],
      systemInstruction: 'sys',
      schema: IntentClassificationSchema,
      requiredFields: INTENT_REQUIRED,
      fallbackValue: { intent: 'PROBLEM_SOLVING', needsProblemSolver: true },
    });

  it('a key the model left out counts as missing even when the schema has a default for it', async () => {
    const h = scriptedHarness(['{"answer": "x"}', '{"answer": "x"}']);
    const res = await callIntent(h);
    assert.equal(h.calls.length, 2);
    assert.equal(res.model, 'fallback-heuristic');
    assert.equal(res.data.intent, 'PROBLEM_SOLVING');
  });

  it('false is a valid answer for a required yes/no field', async () => {
    const reply = JSON.stringify({
      intent: 'CONCEPTUAL_DSA',
      needsRetrieval: true,
      needsProblemSolver: false,
      needsCodeAnalysis: false,
      needsValidation: false,
      confidence: 0.9,
      reason: 'concept question',
    });
    const h = scriptedHarness([reply]);
    const res = await callIntent(h);
    assert.equal(h.calls.length, 1);
    assert.equal(res.data.intent, 'CONCEPTUAL_DSA');
  });

  it('in the graph, a nonsense classifier reply no longer skips the problem solver', async () => {
    const h = scriptedHarness(['{"answer": "x"}']);
    const deps = fakeDeps({ streamParts: ['ok\n'] });
    const realStructured = h.generateStructured.bind(h);
    const llmHarness = {
      ...deps.llmHarness,
      generateStructured: (args) =>
        args.schema === IntentClassificationSchema ? realStructured(args) : deps.llmHarness.generateStructured(args),
    };
    const swarm = createMultiAgentSwarm({ ...deps, llmHarness });
    const result = await swarm.invoke({
      userQuery: 'Solve two sum in python',
      language: 'python',
      threadId: 't4',
      userId: 'u4',
      traceId: 'tr4',
    });
    assert.equal(result.intentClassification.intent, 'PROBLEM_SOLVING');
    assert.ok(result.problemSolution, 'problem solver must run');
  });
});
