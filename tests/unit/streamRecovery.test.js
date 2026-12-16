// A chat answer whose stream breaks part-way (e.g. Gemini 503 "high demand" mid-answer) must not be replaced
// by the bare "Grounded Sources" fallback.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.GEMINI_API_KEY ||= 'test-dummy-key-not-real';
const { createMultiAgentSwarm } = await import('../../core/multiAgentGraph.js');

const PARTIAL =
  'A **Binary Search Tree (BST)** is a binary tree where every node in the left subtree is smaller than the node,\n' +
  'and every node in the right subtree is larger.\n';
const FULL = `${PARTIAL}Search, insert and delete take O(h) time, which is O(log n) when the tree is balanced.`;

const busy = () => Object.assign(new Error('got status: UNAVAILABLE. {"error":{"code":503}}'), { status: 503 });

function run({ retryWorks }) {
  const streamed = [];
  let generateCalls = 0;
  const swarm = createMultiAgentSwarm({
    llmHarness: {
      async generate() {
        generateCalls += 1;
        if (!retryWorks) throw busy();
        return { text: FULL, tokens: 10, model: 'mock' };
      },
      async generateStructured({ fallbackValue }) {
        return { data: fallbackValue, tokens: 1, model: 'mock' };
      },
      async generateStream({ onToken }) {
        onToken(PARTIAL);
        throw busy();
      },
    },
    vectorStore: { async hybridSearch() { return []; }, async getStats() { return {}; } },
    embeddingProvider: { async embedQuery() { return new Array(768).fill(0.01); } },
    checkpointer: {
      async ensureConversation() {}, async loadLatestCheckpoint() { return null; },
      async saveCheckpoint() { return 'ckpt'; }, async recordTurn() {},
    },
    onEvent: (e) => e.type === 'token' && streamed.push(e.delta),
  });
  return swarm
    .invoke({ userQuery: 'What is BST?', threadId: 't-sr', userId: 'u-sr', traceId: 'tr-sr' })
    .then((result) => ({ result, streamed: streamed.join(''), generateCalls: () => generateCalls }));
}

describe('Chat answer when the model stream breaks part-way', () => {
  it('asks again without streaming and returns the full answer', async () => {
    const { result, streamed } = await run({ retryWorks: true });
    assert.match(result.finalAnswer, /O\(log n\)/);
    assert.doesNotMatch(result.finalAnswer, /Grounded Sources/);
    assert.equal(result.answerSource, 'model', 'a full answer may be cached');
    assert.equal((streamed.match(/Binary Search Tree/g) || []).length, 1, 'no second copy appended to the stream');
  });

  it('keeps the partial answer (with a note) when the retry fails too', async () => {
    const { result, streamed } = await run({ retryWorks: false });
    assert.match(result.finalAnswer, /Binary Search Tree/);
    assert.match(result.finalAnswer, /stopped part-way/);
    assert.equal(result.answerSource, 'model_partial', 'a cut-off answer is never cached');
    assert.doesNotMatch(result.finalAnswer, /Grounded Sources/);
    assert.doesNotMatch(streamed, /DSA Analysis/, 'the bare fallback is not streamed after the partial text');
  });
});
