// Phase 6.7 Higher findings H4 (CSP), H5 (CORS) and H6 (/stats). Each test failed before its fix.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../../backend/server.js';
import { closePool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

after(async () => {
  await closePool();
  await cacheService.close();
});

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const memoryAuth = {
  async verifyAccessToken(tok) {
    if (tok === 'user-jwt') return { user: { id: 'u1', email: 'u@dsa.dev', name: 'U', role: 'user' }, claims: {} };
    if (tok === 'admin-jwt') return { user: { id: 'a1', email: 'a@dsa.dev', name: 'A', role: 'admin' }, claims: {} };
    throw Object.assign(new Error('Invalid'), { statusCode: 401 });
  },
};
const fakeService = { async getPlatformStats() { return { authMode: 'required', sandboxMode: 'docker' }; } };

async function withServer(fn) {
  const server = createApp(fakeService, { authService: memoryAuth }).listen(0);
  await new Promise((r) => server.once('listening', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

describe('H4: the page sends a Content-Security-Policy that blocks injected scripts', () => {
  it('Express sends a strict CSP (scripts only from our own origin)', async () => {
    const csp = await withServer(async (base) => (await fetch(`${base}/api/health`)).headers.get('content-security-policy'));
    assert.ok(csp, 'CSP header present');
    const script = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src'));
    assert.equal(script, "script-src 'self'");
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
  });

  it('index.html has no inline script (it would be blocked by the CSP)', () => {
    assert.doesNotMatch(read('index.html'), /<script(?![^>]*\bsrc=)[^>]*>/);
  });

  it('CloudFront sends the same policy as Express', async () => {
    const { cspHeaderValue } = await import('../../backend/middleware/securityHeaders.js');
    const tf = read('terraform/modules/cloudfront_alb/main.tf');
    assert.ok(tf.includes(`content_security_policy = "${cspHeaderValue()}"`), 'terraform CSP matches the app CSP');
    assert.match(tf, /default_cache_behavior \{[^}]*response_headers_policy_id\s*=\s*aws_cloudfront_response_headers_policy\./s);
  });
});

describe('H5: CORS never allows every origin', () => {
  it('in production an empty CORS_ORIGINS stops startup', async () => {
    const { buildCorsOriginCheck } = await import('../../backend/middleware/securityHeaders.js');
    assert.throws(() => buildCorsOriginCheck({ nodeEnv: 'production', corsOrigins: [] }), /CORS_ORIGINS/);
  });

  it('with an empty list outside production only localhost is allowed', async () => {
    const { buildCorsOriginCheck } = await import('../../backend/middleware/securityHeaders.js');
    const check = buildCorsOriginCheck({ nodeEnv: 'development', corsOrigins: [] });
    const ok = (o) => new Promise((r) => check(o, (err) => r(!err)));
    assert.equal(await ok(undefined), true, 'no Origin (curl, same-origin GET)');
    assert.equal(await ok('http://localhost:3000'), true);
    assert.equal(await ok('http://127.0.0.1:5173'), true);
    assert.equal(await ok('https://evil.example'), false);
    assert.equal(await ok('http://localhost.evil.example'), false);
  });

  it('the cluster sets CORS_ORIGINS from a deploy variable', () => {
    assert.match(read('k8s/deployment.yaml'), /name: CORS_ORIGINS\s+value: "REPLACE_WITH_APP_ORIGIN"/);
    const wf = read('.github/workflows/deploy.yml');
    assert.match(wf, /APP_ORIGIN: \$\{\{ vars\.APP_ORIGIN \}\}/);
    assert.match(wf, /s\|REPLACE_WITH_APP_ORIGIN\|\$APP_ORIGIN\|g/);
    assert.match(wf, /for v in [^;]*\bAPP_ORIGIN\b/);
  });
});

describe('H6: /stats is for admins only', () => {
  it('anonymous and normal users get 401/403, admins get the stats', async () => {
    await withServer(async (base) => {
      assert.equal((await fetch(`${base}/api/stats`)).status, 401);
      assert.equal((await fetch(`${base}/api/stats`, { headers: { Authorization: 'Bearer user-jwt' } })).status, 403);
      const admin = await fetch(`${base}/api/stats`, { headers: { Authorization: 'Bearer admin-jwt' } });
      assert.equal(admin.status, 200);
    });
  });
});
