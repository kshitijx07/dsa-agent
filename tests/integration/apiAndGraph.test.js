import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';

// Every graph/service in this file uses a mock model. The graph only calls the model when an API key is
// configured, so set a dummy one (config is frozen at import time) instead of depending on the developer's .env.
process.env.GEMINI_API_KEY ||= 'test-dummy-key-not-real';
const { createMultiAgentSwarm } = await import('../../core/multiAgentGraph.js');
const { createApp } = await import('../../backend/server.js');
const { checkDatabaseHealth, closePool } = await import('../../db/pool.js');
const { DsaApplicationService } = await import('../../services/dsaService.js');
const { LocalHashEmbeddingProvider } = await import('../../ingestion/embeddings/embeddingProvider.js');
const { cacheService } = await import('../../services/cacheService.js');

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
      onEvent: (e) => {
        if (e.type === 'node_complete') executedNodes.push(e.node);
      },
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
      authMode: 'optional',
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

  it('supports Private Notes RAG upload/isolation, Learner Memory APIs, Vision extraction, Semantic Cache, and SSE token streaming', async () => {
    cacheService.clearSemanticMemoryForTest();
    const localEmb = new LocalHashEmbeddingProvider();
    let llmCalls = 0;

    const mockLlm = {
      async generate({ systemInstruction }) {
        llmCalls += 1;
        return { text: `Mock answer (${systemInstruction.slice(0, 20)})`, tokens: 40, model: 'mock-gemini' };
      },
      async generateStream({ onToken }) {
        llmCalls += 1;
        const chunks = ['Streamed ', 'DSA ', 'Response.'];
        for (const c of chunks) onToken?.(c);
        return { text: chunks.join(''), tokens: 35, model: 'mock-gemini' };
      },
      async generateStructured({ schema, fallbackValue }) {
        llmCalls += 1;
        return { data: schema.parse(fallbackValue || {}), tokens: 30, model: 'mock-gemini' };
      },
    };

    const mockStore = {
      async hybridSearch(_q, _v, opts) {
        assert.ok(opts.filters?.userId);
        return [
          {
            id: 'shared-1',
            citationId: 'seed-dsa-pdf:chk-0',
            title: 'Shared DSA PDF',
            heading: 'Fenwick Tree',
            content: 'Fenwick Tree supports prefix sums and point updates in O(log N).',
            finalScore: 0.91,
          },
        ];
      },
      async ensureSource() {
        throw new Error('offline-memory-mode');
      },
    };

    const mockCheckpointer = {
      async loadLatestCheckpoint() { return null; },
      async ensureConversation() {},
      async recordTurn() {},
      async saveCheckpoint() {},
    };

    const svc = new DsaApplicationService({
      vectorStore: mockStore,
      embeddingProvider: localEmb,
      llmHarness: mockLlm,
      checkpointer: mockCheckpointer,
    });

    // 1. Upload private note under user-alice & verify user-bob cannot see it
    const uploaded = await svc.uploadPersonalNote({
      userId: 'user-alice',
      fileName: 'fenwick_template.cpp',
      contentText: '// Private Fenwick template\nint bit[1000];\nvoid update(int i, int v) { bit[i] += v; }',
      topics: ['fenwick-tree'],
    });
    assert.equal(uploaded.note.visibility, 'private');
    assert.equal((await svc.listPersonalNotes('user-alice')).length, 1);
    assert.equal((await svc.listPersonalNotes('user-bob')).length, 0);

    // 2. Semantic cache miss then semantic cache hit + streaming token verification
    const streamEvents = [];
    const firstRes = await svc.chatOrSolve({
      question: 'Explain Fenwick tree point update complexity',
      userId: 'user-alice',
      language: 'cpp',
      onEvent: (evt) => streamEvents.push(evt),
    });
    assert.ok(firstRes.retrievedChunks.some((c) => c.visibility === 'private'));
    assert.ok(streamEvents.some((e) => e.type === 'token' && e.delta.length > 0));
    const callsAfterFirst = llmCalls;

    const secondRes = await svc.chatOrSolve({
      question: 'Explain Fenwick tree point update complexity',
      userId: 'user-alice',
      language: 'cpp',
    });
    assert.equal(secondRes.cacheHit, 'semantic');
    assert.equal(llmCalls, callsAfterFirst);

    // 3. Learner memory automatically recorded fenwick-tree interaction for user-alice
    const memProfile = await svc.getLearnerMemory('user-alice');
    assert.ok(memProfile.topics.length >= 1);

    // 4. Multimodal Vision attachment routes cleanly through visionExtractor node
    const visionEvents = [];
    const visionSwarm = createMultiAgentSwarm({
      llmHarness: mockLlm,
      vectorStore: mockStore,
      embeddingProvider: localEmb,
      checkpointer: mockCheckpointer,
      onEvent: (evt) => visionEvents.push(evt),
    });
    await visionSwarm.invoke({
      userQuery: 'Find shortest path in attached graph',
      imageAttachment: { mimeType: 'image/png', dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' },
      language: 'python',
      threadId: 'vision-test-1',
    });
    assert.ok(visionEvents.some((e) => e.node === 'visionExtractor'));

    // 5. Express HTTP routes for /api/v1/notes, /api/v1/learner/memory, and SSE /api/v1/chat/stream tokens
    const memoryAuth = {
      async verifyAccessToken(tok) {
        if (tok === 'alice-jwt') return { user: { id: 'user-alice', email: 'alice@dsa.dev', name: 'Alice', role: 'user' }, claims: {} };
        throw Object.assign(new Error('Invalid'), { statusCode: 401 });
      },
    };
    const app = createApp(svc, { authService: memoryAuth });
    const server = app.listen(0);
    try {
      const port = server.address().port;
      const notesRes = await fetch(`http://127.0.0.1:${port}/api/v1/notes`, {
        headers: { Authorization: 'Bearer alice-jwt' },
      });
      assert.equal(notesRes.status, 200);
      const notesJson = await notesRes.json();
      assert.equal(notesJson.notes.length, 1);

      const memRes = await fetch(`http://127.0.0.1:${port}/api/v1/learner/memory`, {
        headers: { Authorization: 'Bearer alice-jwt' },
      });
      assert.equal(memRes.status, 200);

      const reviewRes = await fetch(`http://127.0.0.1:${port}/api/v1/learner/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer alice-jwt' },
        body: JSON.stringify({ topic: 'fenwick-tree', quality: 5 }),
      });
      assert.equal(reviewRes.status, 200);

      const sseRes = await fetch(`http://127.0.0.1:${port}/api/v1/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer alice-jwt' },
        body: JSON.stringify({ question: 'Explain Fenwick tree point update complexity', language: 'cpp' }),
      });
      assert.equal(sseRes.status, 200);
      const sseText = await sseRes.text();
      assert.ok(sseText.includes('event: token'));
      assert.ok(sseText.includes('event: complete'));
    } finally {
      server.close();
    }
  });

  it('supports Past-Submission RAG, Dual Compare retrieval, RAG Hints, Starter Templates, Micro-Quiz, Editorial-Slice, and GitHub Sync', async () => {
    const localEmb = new LocalHashEmbeddingProvider();
    let searchCalls = [];
    const mockStore = {
      async hybridSearch(q) {
        searchCalls.push(q);
        return [
          {
            id: `hit-${searchCalls.length}`,
            citationId: `seed-dsa:chk-${searchCalls.length}`,
            title: 'Algorithms Textbook',
            heading: q.slice(0, 40),
            content: `${q}: Optimal complexity uses invariant tracking and monotonicity.`,
            finalScore: 0.89,
          },
        ];
      },
      async ensureSource() {
        throw new Error('offline-memory');
      },
    };
    const mockLlm = {
      async generate({ systemInstruction }) {
        return { text: `Grounded comparison (${systemInstruction.slice(0, 15)})`, tokens: 45, model: 'mock-gemini' };
      },
      async generateStructured({ schema, fallbackValue }) {
        return { data: schema.parse(fallbackValue || {}), tokens: 35, model: 'mock-gemini' };
      },
    };
    const mockCheckpointer = {
      async loadLatestCheckpoint() { return null; },
      async ensureConversation() {},
      async recordTurn() {},
      async saveCheckpoint() {},
    };

    const svc = new DsaApplicationService({
      vectorStore: mockStore,
      embeddingProvider: localEmb,
      llmHarness: mockLlm,
      checkpointer: mockCheckpointer,
    });

    // 1. Past-Submission RAG + Starter Template retrieval
    await svc.saveSubmissionMemory({
      userId: 'u-rag-1',
      problemKey: 'trapping-rain-water',
      title: 'Trapping Rain Water',
      language: 'python',
      code: 'def trap(h):\n  l, r = 0, len(h)-1\n  return 0',
      topics: ['two-pointers'],
    });
    const templates = await svc.getStarterTemplates({
      problemKey: 'trapping-rain-water',
      topics: ['two-pointers'],
      language: 'python',
      userId: 'u-rag-1',
    });
    assert.ok(templates.some((t) => t.source === 'past-submission'));

    // 2. RAG-grounded progressive hints
    const hintsRes = await svc.generateProgressiveHints({
      problemStatement: 'Find shortest path with non-negative weights',
      language: 'python',
      userId: 'u-rag-1',
    });
    assert.ok(hintsRes.hints.length >= 1);
    assert.ok(hintsRes.citations.length >= 1);

    // 3. Concept Compare dual parallel retrieval
    searchCalls = [];
    const swarm = createMultiAgentSwarm({
      llmHarness: mockLlm,
      vectorStore: mockStore,
      embeddingProvider: localEmb,
      checkpointer: mockCheckpointer,
    });
    const cmpRes = await swarm.invoke({
      userQuery: 'Compare Dijkstra vs Bellman-Ford',
      language: 'python',
      threadId: 'cmp-thread-1',
    });
    assert.deepEqual(cmpRes.compareEntities, ['Dijkstra', 'Bellman-Ford']);
    assert.equal(searchCalls.length, 2);

    // 4. Micro-Quiz + Editorial Slice RAG
    const quizRes = await svc.generateMicroQuiz({ userId: 'u-rag-1', topic: 'two-pointers' });
    assert.ok(quizRes.quiz.options.length >= 2);
    const edRes = await svc.sliceEditorialHint({
      problemKey: 'cf-100a',
      code: 'for i in range(n): pass',
      language: 'python',
      editorialText: 'Step 1: Sort the array first.\n\nStep 2: Use two pointers to maintain monotonic difference in O(N).',
    });
    assert.ok(edRes.slice.missingLemmaHint.length > 0);

    // 5. GitHub Repo Connector with mock fetch
    const ghSync = await svc.syncGitHubRepoNotes({
      userId: 'u-rag-1',
      repoUrl: 'https://github.com/octocat/dsa-solutions',
      limit: 2,
      fetchFn: async (url) => {
        if (url.includes('/repos/octocat/dsa-solutions/git/trees')) {
          return new Response(JSON.stringify({ tree: [{ type: 'blob', path: 'dp/knapsack.py', size: 120 }] }), { status: 200 });
        }
        if (url.includes('/repos/octocat/dsa-solutions')) {
          return new Response(JSON.stringify({ default_branch: 'main' }), { status: 200 });
        }
        return new Response('def knapsack(w, v, cap):\n    return 0\n', { status: 200 });
      },
    });
    assert.equal(ghSync.syncedCount, 1);

    // 6. REST API checks
    const memoryAuth = {
      async verifyAccessToken(tok) {
        if (tok === 'u-rag-jwt') return { user: { id: 'u-rag-1', email: 'r@dsa.dev', name: 'R', role: 'user' }, claims: {} };
        throw Object.assign(new Error('Invalid'), { statusCode: 401 });
      },
    };
    const app = createApp(svc, { authService: memoryAuth });
    const server = app.listen(0);
    try {
      const port = server.address().port;
      const quizHttp = await fetch(`http://127.0.0.1:${port}/api/v1/knowledge/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer u-rag-jwt' },
        body: JSON.stringify({ topic: 'two-pointers' }),
      });
      assert.equal(quizHttp.status, 200);

      const tplHttp = await fetch(`http://127.0.0.1:${port}/api/v1/problems/two-sum/templates?language=cpp`, {
        headers: { Authorization: 'Bearer u-rag-jwt' },
      });
      assert.equal(tplHttp.status, 200);
      const tplJson = await tplHttp.json();
      assert.ok(tplJson.templates.length >= 1);

      const subHttp = await fetch(`http://127.0.0.1:${port}/api/v1/submissions/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer u-rag-jwt' },
        body: JSON.stringify({ problemKey: 'two-sum', title: 'Two Sum', language: 'python', code: 'def twoSum(): return []' }),
      });
      assert.equal(subHttp.status, 201);

      const edHttp = await fetch(`http://127.0.0.1:${port}/api/v1/problems/two-sum/editorial-slice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer u-rag-jwt' },
        body: JSON.stringify({ code: 'def solve(): pass', language: 'python', editorialText: 'Use a hash map to look up target - nums[i] in O(1).' }),
      });
      assert.equal(edHttp.status, 200);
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
    await cacheService.close();
  });
});
