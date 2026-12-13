// Phase 6.7 Medium findings M8 (knowledge tool length) and M9 (unknown language). Failed before their fixes.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../backend/server.js';
import { getLanguageAdapter } from '../../execution/languages.js';
import { closePool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

after(async () => {
  await closePool();
  await cacheService.close();
});

const memoryAuth = {
  async verifyAccessToken(tok) {
    if (tok === 'user-jwt') return { user: { id: 'u1', email: 'u@dsa.dev', name: 'U', role: 'user' }, claims: {} };
    throw Object.assign(new Error('Invalid'), { statusCode: 401 });
  },
};
const fakeService = {
  async queryKnowledgeBase({ query }) { return { chunks: [], queryLength: query.length }; },
  async getProblemContext({ language }) { return { adapter: getLanguageAdapter(language).id }; },
};

async function withServer(fn) {
  const server = createApp(fakeService, { authService: memoryAuth }).listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}
const auth = { Authorization: 'Bearer user-jwt', 'Content-Type': 'application/json' };

describe('M8: the chat knowledge tool accepts anything the chat box accepts', () => {
  it('a 5000-character question is accepted by /mcp/query (the chat box allows 8000)', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/v1/mcp/query`, { method: 'POST', headers: auth, body: JSON.stringify({ query: 'a'.repeat(5000) }) });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).queryLength, 5000);
      const tooLong = await fetch(`${base}/api/v1/mcp/query`, { method: 'POST', headers: auth, body: JSON.stringify({ query: 'a'.repeat(8001) }) });
      assert.equal(tooLong.status, 400, 'still capped');
    });
  });
});

describe('M9: an unknown language is a 400 with a clear message, not a 500', () => {
  it('getLanguageAdapter marks the error as a client error', () => {
    assert.throws(() => getLanguageAdapter('cobol'), (err) => err.statusCode === 400 && /Allowed:/.test(err.message));
  });

  it('GET /problems/:key?language=cobol returns 400', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/v1/problems/two-sum?language=cobol`, { headers: auth });
      assert.equal(res.status, 400);
      assert.equal((await fetch(`${base}/api/v1/problems/two-sum?language=py`, { headers: auth })).status, 200);
    });
  });
});
