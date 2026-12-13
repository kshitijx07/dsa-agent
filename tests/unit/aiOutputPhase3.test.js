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
