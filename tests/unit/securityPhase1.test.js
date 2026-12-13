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

// ---------------------------------------------------------------------------
// Fix 1.2 — public sign-up must never grant admin
// ---------------------------------------------------------------------------
function memoryUserRepo() {
  const users = [];
  const revoked = new Set();
  return {
    users,
    async findByEmail(email) {
      return users.find((u) => u.email === String(email).toLowerCase()) || null;
    },
    async findById(id) {
      return users.find((u) => u.id === id) || null;
    },
    async createUser({ email, name, passwordHash, role }) {
      const u = { id: `u-${users.length + 1}`, email: email.toLowerCase(), name, password_hash: passwordHash, role, is_active: true };
      users.push(u);
      return u;
    },
    async countUsers() {
      return users.length;
    },
    async touchLastLogin() {},
    async isTokenRevoked(jti) {
      return revoked.has(jti);
    },
    async revokeToken({ jti }) {
      revoked.add(jti);
    },
  };
}

const TEST_SECRET = 'phase1-unit-test-jwt-secret-0123456789abcdef';

describe('Fix 1.2: public sign-up never grants admin', async () => {
  const { AuthService } = await import('../../services/authService.js');

  it('the first user to sign up into an empty system is a normal user', async () => {
    const svc = new AuthService({ repo: memoryUserRepo(), secret: TEST_SECRET });
    const session = await svc.register({ email: 'first@dsa.dev', name: 'First', password: 'StrongPass123!' });
    assert.equal(session.user.role, 'user');
  });

  it('signing up with the configured admin email does not grant admin', async () => {
    const svc = new AuthService({
      repo: memoryUserRepo(),
      secret: TEST_SECRET,
      defaultAdminEmail: 'boss@dsa.dev',
      defaultAdminPassword: '',
    });
    const session = await svc.register({ email: 'Boss@DSA.dev', name: 'Attacker', password: 'StrongPass123!' });
    assert.equal(session.user.role, 'user');
  });

  it('the protected setup step (ensureSeedAdmin) creates the admin from server settings', async () => {
    const repo = memoryUserRepo();
    const svc = new AuthService({
      repo,
      secret: TEST_SECRET,
      defaultAdminEmail: 'Boss@DSA.dev',
      defaultAdminPassword: 'SetupPass123!',
    });
    const admin = await svc.ensureSeedAdmin();
    assert.equal(admin.role, 'admin');
    const session = await svc.login({ email: 'boss@dsa.dev', password: 'SetupPass123!' });
    assert.equal(session.user.role, 'admin');
  });

  it('ensureSeedAdmin refuses to promote an account someone already registered with the admin email', async () => {
    const repo = memoryUserRepo();
    const svc = new AuthService({
      repo,
      secret: TEST_SECRET,
      defaultAdminEmail: 'boss@dsa.dev',
      defaultAdminPassword: 'SetupPass123!',
    });
    await svc.register({ email: 'boss@dsa.dev', name: 'Squatter', password: 'StrongPass123!' });
    const result = await svc.ensureSeedAdmin();
    assert.equal(result, null, 'must not return/adopt the squatted account');
    assert.equal(repo.users.find((u) => u.email === 'boss@dsa.dev').role, 'user');
  });
});

// ---------------------------------------------------------------------------
// Fix 1.3 — role and active status come from the database on every request
// ---------------------------------------------------------------------------
describe('Fix 1.3: demoting or disabling a user takes effect immediately', async () => {
  const { AuthService } = await import('../../services/authService.js');

  async function adminWithToken() {
    const repo = memoryUserRepo();
    const svc = new AuthService({
      repo,
      secret: TEST_SECRET,
      defaultAdminEmail: 'boss@dsa.dev',
      defaultAdminPassword: 'SetupPass123!',
    });
    await svc.ensureSeedAdmin();
    const { token } = await svc.login({ email: 'boss@dsa.dev', password: 'SetupPass123!' });
    const row = repo.users.find((u) => u.email === 'boss@dsa.dev');
    return { repo, svc, token, row };
  }

  it('a token issued while admin is treated as a normal user after demotion', async () => {
    const { svc, token, row } = await adminWithToken();
    assert.equal((await svc.verifyAccessToken(token)).user.role, 'admin');
    row.role = 'user';
    assert.equal((await svc.verifyAccessToken(token)).user.role, 'user');
  });

  it('a token for a disabled account is rejected with 401', async () => {
    const { svc, token, row } = await adminWithToken();
    row.is_active = false;
    await assert.rejects(() => svc.verifyAccessToken(token), (err) => err.statusCode === 401);
  });

  it('a token for a deleted account is rejected with 401', async () => {
    const { repo, svc, token } = await adminWithToken();
    repo.users.length = 0;
    await assert.rejects(() => svc.verifyAccessToken(token), (err) => err.statusCode === 401);
  });
});

// ---------------------------------------------------------------------------
// Fix 1.4 — production refuses weak or placeholder JWT secrets
// ---------------------------------------------------------------------------
describe('Fix 1.4: production refuses weak or placeholder JWT secrets', async () => {
  const { loadConfig } = await import('../../config/index.js');
  const prod = (JWT_SECRET) => ({ NODE_ENV: 'production', ...(JWT_SECRET === undefined ? {} : { JWT_SECRET }) });

  for (const [label, secret] of [
    ['missing', undefined],
    ['Terraform placeholder', 'REPLACE_WITH_STRONG_RANDOM_SECRET'],
    ['.env.example value', 'replace-with-strong-32-char-random-secret-in-prod'],
    ['.env.test.example value', 'audit-only-32-byte-strong-test-secret-0123456789'],
    ['dev default', 'dev-insecure-change-me-32-chars-minimum!'],
    ['short (20 chars)', 'aB3dE5gH7jK9mN1pQ3sT'],
    ['placeholder word, long', 'please-change-me-before-going-live-0123456789'],
  ]) {
    it(`rejects ${label}`, () => {
      assert.throws(() => loadConfig(prod(secret)), /JWT_SECRET/);
    });
  }

  it('accepts a strong random 48-character secret', () => {
    const cfg = loadConfig(prod('q8Zr2LwT5nXv1Kc9Hd4Js7Pm0Bf3Gy6Ua8Ne1Ri5Ow2Tx4Lz'));
    assert.equal(cfg.nodeEnv, 'production');
  });

  it('development still starts without any JWT_SECRET', () => {
    const cfg = loadConfig({ NODE_ENV: 'development' });
    assert.equal(cfg.nodeEnv, 'development');
  });
});

// ---------------------------------------------------------------------------
// Fix 1.5 — users may add new problems but never overwrite existing ones
// ---------------------------------------------------------------------------
function fakeProblemsTable() {
  const rows = new Map([
    ['two-sum', { problem_key: 'two-sum', title: 'Two Sum', source_platform: 'curated', statement: 'ORIGINAL curated statement' }],
  ]);
  async function query(sql, params = []) {
    if (/INSERT INTO dsa_problems/i.test(sql)) {
      const key = params[0];
      const existing = rows.get(key);
      if (existing) {
        if (/DO UPDATE/i.test(sql)) {
          Object.assign(existing, { title: params[1], source_platform: params[2], statement: params[7] });
          return { rows: [existing] };
        }
        return { rows: [] }; // ON CONFLICT DO NOTHING
      }
      const row = { problem_key: key, title: params[1], source_platform: params[2], statement: params[7] };
      rows.set(key, row);
      return { rows: [row] };
    }
    if (/SELECT[\s\S]*FROM dsa_problems/i.test(sql)) {
      const row = rows.get(params[0]);
      return { rows: row ? [row] : [] };
    }
    throw new Error(`unexpected SQL in fake: ${sql.slice(0, 60)}`);
  }
  return { rows, query };
}

describe('Fix 1.5: built-in problems cannot be overwritten by normal users', async () => {
  const { PlatformService } = await import('../../services/platformService.js');

  async function startApp(table) {
    const users = {
      'user-token': { id: 'u-user', email: 'u@dsa.dev', name: 'U', role: 'user' },
      'admin-token': { id: 'u-admin', email: 'a@dsa.dev', name: 'A', role: 'admin' },
    };
    const fakeAuth = {
      async verifyAccessToken(token) {
        if (!users[token]) throw Object.assign(new Error('bad token'), { statusCode: 401 });
        return { user: users[token], claims: {} };
      },
    };
    const server = createApp({}, {
      authService: fakeAuth,
      platformService: new PlatformService({ query: table.query }),
      checkDatabaseHealth: async () => ({ healthy: true, pgvectorInstalled: true }),
      authMode: 'optional', // prove the route itself requires login, even when the app does not
    }).listen(0);
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const post = (body, token) =>
      fetch(`${base}/platforms/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    return { server, post };
  }

  const overwrite = { problemKey: 'two-sum', title: 'Hacked', platform: 'codeforces', statement: 'HACKED statement' };

  it('a logged-out caller is refused with 401', async () => {
    const table = fakeProblemsTable();
    const { server, post } = await startApp(table);
    try {
      const res = await post({ title: 'New Problem', platform: 'codeforces' });
      assert.equal(res.status, 401);
    } finally {
      server.close();
    }
  });

  it('a normal user re-importing an existing key leaves the built-in problem unchanged', async () => {
    const table = fakeProblemsTable();
    const { server, post } = await startApp(table);
    try {
      const res = await post(overwrite, 'user-token');
      assert.ok(res.status < 300, `expected success, got ${res.status}`);
      const body = await res.json();
      assert.equal(body.problem.statement, 'ORIGINAL curated statement');
      assert.equal(table.rows.get('two-sum').title, 'Two Sum');
      assert.equal(table.rows.get('two-sum').statement, 'ORIGINAL curated statement');
    } finally {
      server.close();
    }
  });

  it('a normal user can still add a brand-new problem', async () => {
    const table = fakeProblemsTable();
    const { server, post } = await startApp(table);
    try {
      const res = await post({ problemKey: 'cf-1900a', title: 'Cover in Water', platform: 'codeforces' }, 'user-token');
      assert.equal(res.status, 201);
      assert.equal(table.rows.get('cf-1900a').title, 'Cover in Water');
    } finally {
      server.close();
    }
  });

  it('a normal user cannot use platform "curated" (403)', async () => {
    const table = fakeProblemsTable();
    const { server, post } = await startApp(table);
    try {
      const res = await post({ problemKey: 'my-fake-curated', title: 'Fake', platform: 'curated' }, 'user-token');
      assert.equal(res.status, 403);
      assert.equal(table.rows.has('my-fake-curated'), false);
    } finally {
      server.close();
    }
  });

  it('an admin can update an existing problem', async () => {
    const table = fakeProblemsTable();
    const { server, post } = await startApp(table);
    try {
      const res = await post({ ...overwrite, title: 'Two Sum (revised)', statement: 'Revised by admin' }, 'admin-token');
      assert.ok(res.status < 300);
      assert.equal(table.rows.get('two-sum').statement, 'Revised by admin');
    } finally {
      server.close();
    }
  });
});
