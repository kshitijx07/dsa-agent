import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../../backend/server.js';
import { createMultiAgentSwarm } from '../../core/multiAgentGraph.js';
import { DsaApplicationService } from '../../services/dsaService.js';
import { closePool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

after(async () => {
  await cacheService.close();
  await closePool();
});

const mockLlm = {
  async generate() {
    return { text: 'mock answer', tokens: 10, model: 'mock' };
  },
  async generateStructured({ schema, fallbackValue }) {
    return { data: schema.parse(fallbackValue || {}), tokens: 10, model: 'mock' };
  },
};

const mockEmbedding = {
  async embedQuery() {
    return new Array(768).fill(0.01);
  },
};

const mockCheckpointer = {
  async ensureConversation() {},
  async loadLatestCheckpoint() {
    return null;
  },
  async saveCheckpoint() {
    return 'ckpt';
  },
  async recordTurn() {},
};

function recordingVectorStore() {
  const seenFilters = [];
  return {
    seenFilters,
    async hybridSearch(_q, _v, opts) {
      seenFilters.push(opts.filters);
      return [];
    },
  };
}

// ---------------------------------------------------------------------------
// Fix 1.1 — a client-supplied filter must never replace the logged-in user's ID
// ---------------------------------------------------------------------------
describe('Fix 1.1: retrieval is always scoped to the logged-in user', () => {
  it('queryKnowledgeBase searches as the logged-in user even if filters.userId names someone else', async () => {
    const store = recordingVectorStore();
    const svc = new DsaApplicationService({
      vectorStore: store,
      embeddingProvider: mockEmbedding,
      llmHarness: mockLlm,
      checkpointer: mockCheckpointer,
    });

    await svc.queryKnowledgeBase({
      query: `fenwick tree private notes ${Date.now()}-${Math.random()}`,
      userId: 'user-alice',
      filters: { userId: 'user-bob', visibility: 'private' },
    });

    assert.equal(store.seenFilters.length, 1);
    assert.equal(store.seenFilters[0].userId, 'user-alice');
  });

  it('the agent graph retrieval step searches as the logged-in user even if filters.userId names someone else', async () => {
    const store = recordingVectorStore();
    const swarm = createMultiAgentSwarm({
      llmHarness: mockLlm,
      vectorStore: store,
      embeddingProvider: mockEmbedding,
      checkpointer: mockCheckpointer,
    });

    await swarm.invoke({
      userQuery: 'Solve Two Sum in Python with hints',
      language: 'python',
      hintMode: true,
      threadId: `t-${Date.now()}`,
      userId: 'user-alice',
      filters: { userId: 'user-bob', visibility: 'private' },
    });

    assert.ok(store.seenFilters.length > 0, 'retrieval should have run');
    for (const f of store.seenFilters) {
      assert.equal(f.userId, 'user-alice');
    }
  });

  it('API rejects filters containing userId or unknown keys with 400', async () => {
    const calls = [];
    const fakeService = {
      async queryKnowledgeBase(args) {
        calls.push(args);
        return { query: args.query, mode: 'hybrid', matches: [], cached: false };
      },
      async chatOrSolve(args) {
        calls.push(args);
        return { finalAnswer: 'ok' };
      },
    };
    const fakeAuth = {
      async verifyAccessToken() {
        return { user: { id: 'user-alice', email: 'a@x.dev', name: 'Alice', role: 'user' }, claims: {} };
      },
    };
    const server = createApp(fakeService, {
      authService: fakeAuth,
      checkDatabaseHealth: async () => ({ healthy: true, pgvectorInstalled: true }),
    }).listen(0);
    try {
      const base = `http://127.0.0.1:${server.address().port}/api`;
      const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer test-token' };

      for (const [endpoint, body] of [
        ['/mcp/query', { query: 'binary search', filters: { userId: 'user-bob', visibility: 'private' } }],
        ['/chat', { question: 'Explain BFS', filters: { userId: 'user-bob' } }],
        ['/mcp/query', { query: 'binary search', filters: { ownerUserId: 'user-bob' } }],
      ]) {
        const res = await fetch(`${base}${endpoint}`, { method: 'POST', headers, body: JSON.stringify(body) });
        assert.equal(res.status, 400, `${endpoint} with ${JSON.stringify(body.filters)} must be rejected`);
      }
      assert.equal(calls.length, 0, 'service must not be called with forbidden filters');

      // Allowed filter keys still work
      const ok = await fetch(`${base}/mcp/query`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: 'binary search', filters: { docType: 'note', language: 'python', topics: ['bfs'] } }),
      });
      assert.equal(ok.status, 200);
      assert.equal(calls.length, 1);
    } finally {
      server.close();
    }
  });
});
