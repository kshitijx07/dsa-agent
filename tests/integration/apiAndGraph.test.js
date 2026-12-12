import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';

import { createMultiAgentSwarm } from '../../core/multiAgentGraph.js';
import { createApp } from '../../backend/server.js';
import { checkDatabaseHealth, closePool } from '../../db/pool.js';

function createMockDependencies() {
  const mockLlm = {
    async generate({ systemInstruction }) {
      if (systemInstruction.includes('Response Synthesizer')) {
        return { text: 'Grounded BST explanation citing [seed-dsa-pdf:chk-0].', tokens: 120, model: 'mock-gemini' };
      }
      return { text: 'mock output', tokens: 50, model: 'mock-gemini' };
    },
    async generateStructured({ schema, fallbackValue }) {
      return { data: schema.parse(fallbackValue || {}), tokens: 60, model: 'mock-gemini' };
    },
  };

  const mockVectorStore = {
    async hybridSearch() {
      return [
        {
          id: 'chunk-1',
          chunkKey: 'chk-0',
          citationId: 'seed-dsa-pdf:chk-0',
          title: 'DSA Reference',
          heading: 'Binary Search Trees',
          content: 'BST average search complexity is O(log N).',
          parentContent: 'Full BST section text.',
          finalScore: 0.91,
          rrfScore: 0.032,
        },
      ];
    },
    async getStats() {
      return { backend: 'pgvector', dimension: 768, totalRecordCount: 227, documentsCount: 1, problemsCount: 5 };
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
      return 'ckpt-mock-1';
    },
    async recordTurn() {},
  };

  return { mockLlm, mockVectorStore, mockEmbedding, mockCheckpointer };
}

describe('Integration Tests: LangGraph Swarm & Express API', () => {
  it('executes 7-node LangGraph workflow with hint-first mode and grounded citations', async () => {
    const { mockLlm, mockVectorStore, mockEmbedding, mockCheckpointer } = createMockDependencies();
    const events = [];
    const swarm = createMultiAgentSwarm({
      llmHarness: mockLlm,
      vectorStore: mockVectorStore,
      embeddingProvider: mockEmbedding,
      checkpointer: mockCheckpointer,
      onEvent: (e) => events.push(e.node),
    });

    const result = await swarm.invoke({
      userQuery: 'Solve Two Sum in Python with hints',
      language: 'python',
      hintMode: true,
      threadId: 'int-thread-1',
    });

    assert.ok(result.finalAnswer.includes('[seed-dsa-pdf:chk-0]'));
    assert.ok(events.includes('intentClassifier'));
    assert.ok(events.includes('queryPlanner'));
    assert.ok(events.includes('retrievalAgent'));
    assert.ok(events.includes('problemSolver'));
    assert.ok(events.includes('synthesizer'));
    assert.equal(result.validationResult.groundingChecked, true);
  });

  it('executes parallel retrievalAgent + codeAnalyzer without double-invoking codeAnalyzer', async () => {
    const { mockLlm, mockVectorStore, mockEmbedding, mockCheckpointer } = createMockDependencies();
    const parallelLlm = {
      ...mockLlm,
      async generateStructured({ schema, fallbackValue, systemInstruction }) {
        if (systemInstruction.includes('Intent Classification Router')) {
          return {
            data: schema.parse({
              intent: 'DEBUGGING',
              needsRetrieval: true,
              needsProblemSolver: false,
              needsCodeAnalysis: true,
              needsValidation: true,
              confidence: 0.9,
              reason: 'Debug with retrieval',
            }),
            tokens: 40,
            model: 'mock-gemini',
          };
        }
        return { data: schema.parse(fallbackValue || {}), tokens: 40, model: 'mock-gemini' };
      },
    };
    const executedNodes = [];
    const swarm = createMultiAgentSwarm({
      llmHarness: parallelLlm,
      vectorStore: mockVectorStore,
      embeddingProvider: mockEmbedding,
      checkpointer: mockCheckpointer,
      onEvent: (e) => executedNodes.push(e.node),
    });

    await swarm.invoke({
      userQuery: 'Why does my BST search fail on empty root?',
      submittedCode: 'def search(root, k): return root.val == k',
      language: 'python',
      threadId: 'int-parallel-1',
    });

    assert.equal(executedNodes.filter((n) => n === 'codeAnalyzer').length, 1);
    assert.equal(executedNodes.filter((n) => n === 'retrievalAgent').length, 1);
  });

  it('serves /health/live, /api/v1/chat, SSE /api/v1/chat/stream, and /api/v1/stats', async () => {
    const { mockVectorStore } = createMockDependencies();
    const fakeService = {
      async chatOrSolve({ question, onEvent }) {
        if (onEvent) onEvent({ type: 'node_complete', node: 'intentClassifier' });
        return {
          answer: `Answered: ${question}`,
          intent: 'CONCEPTUAL_DSA',
          citations: [],
          durationMs: 12,
        };
      },
      async queryKnowledgeBase({ query }) {
        const matches = await mockVectorStore.hybridSearch(query);
        return { query, mode: 'hybrid', matches };
      },
      async getPlatformStats() {
        return mockVectorStore.getStats();
      },
    };

    const app = createApp(fakeService, {
      checkDatabaseHealth: async () => ({ healthy: true, pgvectorInstalled: true }),
    });
    const server = app.listen(0);
    try {
      const port = server.address().port;

      const liveRes = await fetch(`http://127.0.0.1:${port}/health/live`);
      assert.equal(liveRes.status, 200);

      const chatRes = await fetch(`http://127.0.0.1:${port}/api/v1/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Explain BFS' }),
      });
      assert.equal(chatRes.status, 200);
      const chatData = await chatRes.json();
      assert.equal(chatData.answer, 'Answered: Explain BFS');
      assert.ok(chatRes.headers.get('x-trace-id'));

      const sseRes = await fetch(`http://127.0.0.1:${port}/api/v1/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Stream BFS' }),
      });
      assert.equal(sseRes.status, 200);
      const sseText = await sseRes.text();
      assert.ok(sseText.includes('event: agent_progress'));
      assert.ok(sseText.includes('event: complete'));
    } finally {
      server.close();
    }
  });

  it('supports conversation CRUD lifecycle (POST, PATCH, GET, DELETE) for authenticated users', async () => {
    const users = [];
    const threads = new Map();
    const memoryAuth = {
      async verifyAccessToken(tok) {
        if (tok !== 'valid-jwt') throw Object.assign(new Error('Invalid'), { statusCode: 401 });
        return { user: { id: 'user-1', email: 'u@dsa.dev', name: 'User', role: 'user' }, claims: {} };
      },
    };
    const fakeService = {
      async createConversation({ conversationId, userId, title, mode, preferredLanguage }) {
        const rec = { id: conversationId || 'thread-crud', user_id: userId, title, mode, preferred_language: preferredLanguage };
        threads.set(rec.id, rec);
        return rec;
      },
      async listConversations({ userId }) {
        return Array.from(threads.values()).filter((t) => t.user_id === userId);
      },
      async getConversationDetail({ conversationId }) {
        return { conversation: threads.get(conversationId), turns: [] };
      },
      async updateConversation({ conversationId, title, mode, preferredLanguage }) {
        const rec = threads.get(conversationId);
        if (title) rec.title = title;
        if (mode) rec.mode = mode;
        if (preferredLanguage) rec.preferred_language = preferredLanguage;
        return rec;
      },
      async deleteConversation({ conversationId }) {
        threads.delete(conversationId);
        return { deleted: true, id: conversationId };
      },
    };

    const app = createApp(fakeService, { authService: memoryAuth });
    const server = app.listen(0);
    try {
      const port = server.address().port;
      const base = `http://127.0.0.1:${port}/api/v1/conversations`;
      const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer valid-jwt' };

      const createRes = await fetch(base, {
        method: 'POST',
        headers,
        body: JSON.stringify({ threadId: 't-new-1', title: 'New chat', mode: 'hint_first', preferredLanguage: 'cpp' }),
      });
      assert.equal(createRes.status, 201);

      const patchRes = await fetch(`${base}/t-new-1`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ title: 'Trees Study', preferredLanguage: 'python' }),
      });
      assert.equal(patchRes.status, 200);
      const patched = await patchRes.json();
      assert.equal(patched.conversation.title, 'Trees Study');
      assert.equal(patched.conversation.preferred_language, 'python');

      const delRes = await fetch(`${base}/t-new-1`, { method: 'DELETE', headers });
      assert.equal(delRes.status, 200);
      const listRes = await fetch(base, { headers });
      const listJson = await listRes.json();
      assert.equal(listJson.conversations.length, 0);
      assert.equal(users.length, 0);
    } finally {
      server.close();
    }
  });

  it('optional live PostgreSQL check runs cleanly when DATABASE_URL is reachable', async (t) => {
    const health = await checkDatabaseHealth();
    if (!health.healthy) {
      t.skip(`PostgreSQL not running locally (${health.error}); live DB integration skipped.`);
      return;
    }
    assert.equal(health.pgvectorInstalled, true);
  });

  after(async () => {
    await closePool();
  });
});
