// Revision pack route and the two Mistake Memory MCP tools (fake service).
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../backend/server.js';
import { callTool, getTool } from '../../core/toolRegistry.js';
import { invokeMcpTool } from '../../backend/mcp-server.js';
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
const packs = [];
const mistakes = [];
const fakeService = {
  async buildRevisionPack(args) {
    packs.push(args);
    return { traceId: args.traceId, generatedAt: '2026-12-14T00:00:00.000Z', topics: [{ topic: 'binary-search', cards: [] }], cached: false };
  },
  async findSimilarMistakes(args) {
    mistakes.push(args);
    return { matches: [] };
  },
};

async function withServer(fn, authMode = 'optional') {
  const server = createApp(fakeService, { authService: memoryAuth, authMode }).listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

describe('Revision pack API', () => {
  it('needs a login even when the server allows anonymous use, and is built for the signed-in user', async () => {
    await withServer(async (base) => {
      assert.equal((await fetch(`${base}/api/v1/revision-pack`)).status, 401);
      packs.length = 0;
      const res = await fetch(`${base}/api/v1/revision-pack?userId=someone-else`, { headers: { Authorization: 'Bearer user-jwt' } });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).topics[0].topic, 'binary-search');
      assert.equal(packs[0].userId, 'u1', 'never a user id from the request');
    });
  });
});

describe('Mistake Memory MCP tools', () => {
  it('are personal: they refuse without a signed-in user and never take a user id argument', async () => {
    for (const name of ['find_my_similar_mistakes', 'build_my_revision_pack']) {
      assert.equal(getTool(name)?.personal, true);
      assert.ok(!('userId' in (getTool(name).jsonSchema.properties || {})));
      const viaMcp = await invokeMcpTool(name, {}, fakeService, 'anonymous');
      assert.equal(viaMcp.isError, true, `${name} refuses anonymous callers`);
    }
  });

  it('find_my_similar_mistakes searches as the caller with their code and bug types', async () => {
    mistakes.length = 0;
    await callTool('find_my_similar_mistakes', { code: 'hi = len(nums)', problemKey: 'binary-search', bugTypes: ['off_by_one'] }, { service: fakeService, userId: 'u7', traceId: 't' });
    assert.deepEqual(
      { userId: mistakes[0].userId, problemKey: mistakes[0].problemKey, bugTypes: mistakes[0].bugTypes, topK: mistakes[0].topK },
      { userId: 'u7', problemKey: 'binary-search', bugTypes: ['off_by_one'], topK: 2 }
    );
  });
});
