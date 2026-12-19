// Coach API routes and the coach_my_attempt MCP tool (fake service).
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../backend/server.js';
import { callTool, getTool } from '../../core/toolRegistry.js';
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
const seen = [];
const fakeService = {
  async coachAttempt(args) {
    seen.push(args);
    args.onEvent?.({ type: 'coach_step', step: 'runTests', label: 'Running your code on the tests', status: 'start' });
    return { traceId: args.traceId, problemKey: args.problemKey, report: { headline: 'ok' }, trail: [{ tool: 'validate_solution', status: 'ok' }] };
  },
};

async function withServer(fn) {
  const server = createApp(fakeService, { authService: memoryAuth, skipQuotas: true }).listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}
const auth = { Authorization: 'Bearer user-jwt', 'Content-Type': 'application/json' };
const body = (extra = {}) => JSON.stringify({ problemKey: 'two-sum', code: 'def solve(): pass', language: 'python', ...extra });

describe('Coach API', () => {
  it('needs a login and valid input', async () => {
    await withServer(async (base) => {
      const anon = await fetch(`${base}/api/v1/coach`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body() });
      assert.equal(anon.status, 401);
      assert.equal((await fetch(`${base}/api/v1/coach`, { method: 'POST', headers: auth, body: body({ language: 'cobol' }) })).status, 400);
      assert.equal((await fetch(`${base}/api/v1/coach`, { method: 'POST', headers: auth, body: body({ code: '' }) })).status, 400);
      assert.equal((await fetch(`${base}/api/v1/coach/stream`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body() })).status, 401);
    });
  });

  it('runs the coach as the signed-in user, whatever the body says', async () => {
    await withServer(async (base) => {
      seen.length = 0;
      const res = await fetch(`${base}/api/v1/coach`, { method: 'POST', headers: auth, body: body({ userId: 'someone-else' }) });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.report.headline, 'ok');
      assert.equal(seen[0].userId, 'u1');
      assert.equal(seen[0].revealSolution, false, 'no spoilers by default');
    });
  });

  it('the stream sends the steps as they happen, then the report', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/v1/coach/stream`, { method: 'POST', headers: auth, body: body() });
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /text\/event-stream/);
      const text = await res.text();
      const events = [...text.matchAll(/^event: (\w+)$/gm)].map((m) => m[1]);
      assert.deepEqual(events, ['start', 'agent_progress', 'complete']);
      assert.match(text, /"step":"runTests"/);
      assert.match(text, /"headline":"ok"/);
    });
  });
});

describe('coach_my_attempt: the same coach as an MCP tool', () => {
  it('is a personal tool that calls the same service method', async () => {
    assert.equal(getTool('coach_my_attempt')?.personal, true);
    await assert.rejects(callTool('coach_my_attempt', { code: 'x', language: 'python' }, { service: fakeService, userId: 'anonymous' }), (e) => e.code === 'SIGN_IN_NEEDED');
    seen.length = 0;
    const { result } = await callTool('coach_my_attempt', { problemKey: 'two-sum', code: 'def solve(): pass', language: 'python' }, { service: fakeService, userId: 'u9', traceId: 't' });
    assert.equal(seen[0].userId, 'u9');
    assert.equal(result.report.headline, 'ok');
    assert.equal(result.trail.length, 1);
  });
});
