import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../backend/server.js';
import { loadConfig } from '../../config/index.js';
import { closePool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

after(async () => {
  await closePool();
  await cacheService.close();
});

const memoryAuth = {
  async verifyAccessToken(tok) {
    if (tok === 'user-jwt') return { user: { id: 'u1', email: 'u@dsa.dev', name: 'U', role: 'user' }, claims: {} };
    if (tok === 'admin-jwt') return { user: { id: 'a1', email: 'a@dsa.dev', name: 'A', role: 'admin' }, claims: {} };
    throw Object.assign(new Error('Invalid'), { statusCode: 401 });
  },
};
const fakeService = {
  async listIngestionJobs() {
    return [{ id: 'job-1', error_message: 'fetch failed for https://internal.example/secret-path' }];
  },
};

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

/** Adds a probe route that reports what Express thinks the client IP is (moved first, before 404/auth). */
function appWithIpProbe(trustProxy) {
  const app = createApp(fakeService, { authService: memoryAuth, trustProxy });
  app.get('/__ip_probe', (req, res) => res.json({ ip: req.ip }));
  // Express 4 router: put it right after Express's own init layer (which adds res.json), before the app's routes.
  const stack = app._router.stack;
  const probe = stack.pop();
  stack.splice(stack.findIndex((l) => l.name === 'expressInit') + 1, 0, probe);
  return app;
}

describe('Fix 4.1: client IP behind a load balancer (trust proxy)', () => {
  it('TRUST_PROXY is a hop count; unset means 0 (do not trust X-Forwarded-For)', () => {
    assert.equal(loadConfig({}).trustProxy, 0);
    assert.equal(loadConfig({ TRUST_PROXY: '1' }).trustProxy, 1);
    assert.throws(() => loadConfig({ TRUST_PROXY: 'true' }));
  });

  it('with one trusted proxy, each real client gets its own IP (own rate-limit bucket)', async () => {
    await withServer(appWithIpProbe(1), async (base) => {
      const a = await (await fetch(`${base}/__ip_probe`, { headers: { 'X-Forwarded-For': '203.0.113.7' } })).json();
      const b = await (await fetch(`${base}/__ip_probe`, { headers: { 'X-Forwarded-For': '198.51.100.9' } })).json();
      assert.equal(a.ip, '203.0.113.7');
      assert.equal(b.ip, '198.51.100.9');
    });
  });

  it('a client cannot pick its own IP by sending extra X-Forwarded-For entries', async () => {
    await withServer(appWithIpProbe(1), async (base) => {
      const r = await (await fetch(`${base}/__ip_probe`, { headers: { 'X-Forwarded-For': '1.2.3.4, 203.0.113.7' } })).json();
      assert.equal(r.ip, '203.0.113.7', 'only the entry added by our proxy counts');
    });
  });

  it('with no proxy configured, X-Forwarded-For is ignored', async () => {
    await withServer(appWithIpProbe(0), async (base) => {
      const r = await (await fetch(`${base}/__ip_probe`, { headers: { 'X-Forwarded-For': '203.0.113.7' } })).json();
      assert.notEqual(r.ip, '203.0.113.7');
    });
  });
});

describe('Ingestion job list is admin-only', () => {
  it('no login -> 401, normal user -> 403, admin -> 200', async () => {
    await withServer(createApp(fakeService, { authService: memoryAuth }), async (base) => {
      const url = `${base}/api/v1/ingestion/jobs`;
      assert.equal((await fetch(url)).status, 401);
      assert.equal((await fetch(url, { headers: { Authorization: 'Bearer user-jwt' } })).status, 403);
      const ok = await fetch(url, { headers: { Authorization: 'Bearer admin-jwt' } });
      assert.equal(ok.status, 200);
      assert.equal((await ok.json()).jobs.length, 1);
    });
  });
});
