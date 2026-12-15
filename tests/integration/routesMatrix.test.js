import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

import { createApp } from '../../backend/server.js';
import { closePool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

// The app opens a Postgres pool and a Redis client; close both so the test process can exit.
after(async () => {
  await closePool();
  await cacheService.close();
});
import { DsaApplicationService } from '../../services/dsaService.js';
import { LocalHashEmbeddingProvider } from '../../ingestion/embeddings/embeddingProvider.js';
import { AuthService } from '../../services/authService.js';

describe('Phase 3 & 8: API Route Matrix, Boundary Errors & Real MCP Stdio Protocol', () => {
  it('validates positive, negative, boundary, malformed JSON, trace propagation & auth matrix across Express routes', async () => {
    const users = [];
    const revoked = new Set();
    const memoryRepo = {
      async findByEmail(email) { return users.find((u) => u.email === email.toLowerCase()) || null; },
      async findById(id) { return users.find((u) => u.id === id) || null; },
      async createUser({ email, name, passwordHash, role }) {
        const u = { id: `u-${users.length + 1}`, email: email.toLowerCase(), name, password_hash: passwordHash, role, is_active: true };
        users.push(u);
        return u;
      },
      async countUsers() { return users.length; },
      async touchLastLogin() {},
      async isTokenRevoked(jti) { return revoked.has(jti); },
      async revokeToken({ jti }) { revoked.add(jti); },
    };

    const authSvc = new AuthService({ repo: memoryRepo, secret: 'matrix-test-secret-32-bytes-minimum!' });
    let capturedLimits = [];

    const mockLlm = {
      async generate() { return { text: 'Grounded hint output [seed:1].', tokens: 25, model: 'mock' }; },
      async generateStructured({ schema, fallbackValue }) {
        return { data: schema.parse(fallbackValue || {}), tokens: 20, model: 'mock' };
      },
    };
    const mockStore = {
      async hybridSearch() {
        return [{ id: 'c1', citationId: 'seed:1', title: 'DSA', heading: 'Arrays', content: 'O(N) scan', finalScore: 0.9 }];
      },
      async getStats() { return { backend: 'pgvector', dimension: 768, totalRecordCount: 1, documentsCount: 1, problemsCount: 1 }; },
    };

    const svc = new DsaApplicationService({
      vectorStore: mockStore,
      embeddingProvider: new LocalHashEmbeddingProvider(),
      llmHarness: mockLlm,
      checkpointer: {
        async ensureConversation() {},
        async loadLatestCheckpoint() { return null; },
        async saveCheckpoint() { return 'ckpt-1'; },
        async recordTurn() {},
        async listUserConversations({ limit }) { capturedLimits.push(limit); return []; },
      },
    });
    // Override searchProblems / getProblemContext cleanly without DB
    svc.searchProblems = async ({ limit }) => {
      capturedLimits.push(limit);
      return [{ problem_key: 'two-sum', title: 'Two Sum' }];
    };
    svc.getProblemContext = async ({ problemKey }) => {
      if (problemKey === 'db-down') throw new Error('ECONNREFUSED database');
      if (problemKey !== 'two-sum') throw Object.assign(new Error('Not found'), { statusCode: 404 });
      return { problem: { problem_key: 'two-sum', title: 'Two Sum' }, relatedKnowledge: [], similarProblems: [], pastSubmissions: [], starterTemplates: [] };
    };

    const app = createApp(svc, { authMode: 'optional', authService: authSvc, checkDatabaseHealth: async () => ({ healthy: true, pgvectorInstalled: true }) });
    const server = app.listen(0);

    try {
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;

      // 1. Custom X-Trace-Id propagation
      const liveRes = await fetch(`http://127.0.0.1:${server.address().port}/health/live`, {
        headers: { 'x-trace-id': 'audit-trace-123' },
      });
      assert.equal(liveRes.status, 200);
      assert.equal(liveRes.headers.get('x-trace-id'), 'audit-trace-123');

      // 2. Malformed JSON returns 400 (not 500)
      const badJson = await fetch(`${base}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      });
      assert.equal(badJson.status, 400);

      // 3. Zod validation rejects empty question or bad language enum
      const badBody = await fetch(`${base}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '', language: 'rust' }),
      });
      assert.equal(badBody.status, 400);

      // 4. NaN / negative / extreme ?limit query params clamped safely
      const probsNaN = await fetch(`${base}/problems?limit=notanumber`);
      assert.equal(probsNaN.status, 200);
      const probsNeg = await fetch(`${base}/problems?limit=-99`);
      assert.equal(probsNeg.status, 200);
      const probsHuge = await fetch(`${base}/problems?limit=999999`);
      assert.equal(probsHuge.status, 200);
      assert.deepEqual(capturedLimits, [20, 20, 100]);

      // 5. Problem detail distinguishes 404 vs upstream DB outage (500)
      const notFoundRes = await fetch(`${base}/problems/non-existent-slug`);
      assert.equal(notFoundRes.status, 404);
      const dbDownRes = await fetch(`${base}/problems/db-down`);
      assert.equal(dbDownRes.status, 500);

      // 6. Auth register, login, logout revocation & unsupported note extension rejection
      const regRes = await fetch(`${base}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'qa@dsa.dev', name: 'QA Tester', password: 'StrongPassword1!' }),
      });
      assert.equal(regRes.status, 201);
      const { token } = await regRes.json();

      const badNoteExt = await fetch(`${base}/notes/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileName: 'malware.exe', contentText: 'MZ...' }),
      });
      assert.equal(badNoteExt.status, 400);

      const goodNote = await fetch(`${base}/notes/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fileName: 'trees.md', contentText: '# Fenwick\nLowbit x & -x runs in O(log N).' }),
      });
      assert.equal(goodNote.status, 201);

      // Logout revokes token cleanly
      const logoutRes = await fetch(`${base}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(logoutRes.status, 200);
      const meAfterLogout = await fetch(`${base}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(meAfterLogout.status, 401);

      // 7. Endpoint functional matrix (MCP proxy, Hints, Editorial Slice, Knowledge Quiz, Platform SSRF)
      const mcpQ = await fetch(`${base}/mcp/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'arrays scan', topK: 2 }),
      });
      assert.equal(mcpQ.status, 200);

      const hintsRes = await fetch(`${base}/hints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ problemStatement: 'Find duplicate in array', hintLevel: 2 }),
      });
      assert.equal(hintsRes.status, 200);

      const edRes = await fetch(`${base}/problems/two-sum/editorial-slice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'def f(): pass', language: 'python', editorialText: 'Step 1: Hash map tracks complements in O(1) lookup time.' }),
      });
      assert.equal(edRes.status, 200);

      const quizRes = await fetch(`${base}/knowledge/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'arrays' }),
      });
      assert.equal(quizRes.status, 200);

      const ssrfBody = JSON.stringify({ title: 'Internal', platform: 'external_url', sourceUrl: 'http://172.17.0.1:9000/secret' });

      // Import requires login (Fix 1.5): logged-out callers are refused before anything else.
      const anonImport = await fetch(`${base}/platforms/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: ssrfBody,
      });
      assert.equal(anonImport.status, 401);

      // Logged-in users still hit the SSRF guard: private/internal URLs are rejected with 400.
      const importerReg = await fetch(`${base}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'importer@dsa.dev', name: 'Importer', password: 'StrongPassword1!' }),
      });
      assert.equal(importerReg.status, 201);
      const { token: importerToken } = await importerReg.json();
      const ssrfImport = await fetch(`${base}/platforms/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${importerToken}` },
        body: ssrfBody,
      });
      assert.equal(ssrfImport.status, 400);
    } finally {
      server.close();
    }
  });

  it('connects a real MCP SDK client over stdio transport and invokes tools, resources, and prompts', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['backend/mcp-server.js'],
      env: {
        ...process.env,
        EMBEDDING_PROVIDER: 'local-hash',
        LOG_LEVEL: 'error',
        SANDBOX_MODE: 'disabled',
      },
    });
    const client = new Client({ name: 'qa-audit-mcp-client', version: '1.0.0' }, { capabilities: {} });

    try {
      await client.connect(transport);
      const tools = await client.listTools();
      assert.equal(tools.tools.length, 14); // 7 shared + 5 personal + coach_my_attempt + brief_me_on_problem (core/toolRegistry.js)
      assert.ok(tools.tools.some((t) => t.name === 'coach_my_attempt'));
      // No MCP_USER_ID is set for this server, so personal tools must refuse instead of using someone's data.
      const personal = await client.callTool({ name: 'coach_my_attempt', arguments: { code: 'def solve(): pass', language: 'python' } });
      assert.equal(personal.isError, true);
      assert.match(personal.content[0].text, /MCP_USER_ID/);

      const resources = await client.listResources();
      assert.ok(resources.resources.some((r) => r.uri === 'dsa://problems/catalog'));

      const prompts = await client.listPrompts();
      assert.ok(prompts.prompts.some((p) => p.name === 'dsa_solve_structured'));

      const valCall = await client.callTool({
        name: 'validate_solution',
        arguments: { code: 'def solve(x): return x', language: 'python', execute: true },
      });
      assert.equal(Boolean(valCall.isError), false);
      const valJson = JSON.parse(valCall.content[0].text);
      assert.equal(valJson.executionStatus, 'disabled');
      assert.equal(valJson.executed, false);
    } finally {
      await transport.close();
    }
  });
});
