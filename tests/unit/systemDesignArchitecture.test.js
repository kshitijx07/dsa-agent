import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { estimateCostUsdMicros } from '../../config/modelPricing.js';
import {
  GENESIS_HASH,
  computeAuditHash,
  GovernanceService,
} from '../../services/governanceService.js';
import {
  AuthService,
  signJwt,
  verifyJwtSignatureAndClaims,
  getPublicJwks,
} from '../../services/authService.js';
import { refundQuota } from '../../backend/middleware/entitlements.js';
import { FeatureFlagService } from '../../services/featureFlagService.js';
import { StreamBufferService } from '../../services/streamBufferService.js';
import { metricsService } from '../../services/metricsService.js';
import { KeyRotator } from '../../ingestion/embeddings/embeddingProvider.js';
import { executeInRemoteSandbox } from '../../execution/remoteSandboxClient.js';
import { createSandboxHttpServer } from '../../execution/sandboxServer.js';
import { McpTokenService, hashMcpToken } from '../../services/mcpTokenService.js';
import { OrgService } from '../../services/orgService.js';
import { BillingService } from '../../services/billingService.js';

function mockRes() {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    body: null,
    setHeader(k, v) { headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(obj) { this.body = obj; return this; },
  };
}

test('estimateCostUsdMicros computes exact integer micro-USD and splits totalTokens 65/35', () => {
  // gemini-2.5-flash: 300 in / 2500 out per 1K tokens
  assert.equal(estimateCostUsdMicros({ model: 'gemini-2.5-flash', inputTokens: 1000, outputTokens: 1000 }), 2800);
  // gemini-2.5-pro: 1250 in / 10000 out per 1K tokens
  assert.equal(estimateCostUsdMicros({ model: 'gemini-2.5-pro', inputTokens: 2000, outputTokens: 500 }), 7500);
  // Unknown model falls back to default (500 in / 2500 out)
  assert.equal(estimateCostUsdMicros({ model: 'custom-model', inputTokens: 1000, outputTokens: 1000 }), 3000);
  // Only totalTokens provided -> 65% input (650) + 35% output (350)
  const split = estimateCostUsdMicros({ model: 'gemini-2.5-flash', totalTokens: 1000 });
  assert.equal(split, Math.round((650 * 300 + 350 * 2500) / 1000));
});

test('GovernanceService.verifyAuditChain validates intact chain and catches tampering', async () => {
  const e1 = {
    seq: 1,
    actor_id: 'admin-1',
    action: 'role_changed',
    target_type: 'users',
    target_id: 'u-1',
    before_state: { role: 'user' },
    after_state: { role: 'mentor' },
    trace_id: 'req-1',
    prev_hash: GENESIS_HASH,
  };
  e1.entry_hash = computeAuditHash({
    prevHash: e1.prev_hash,
    actorId: e1.actor_id,
    action: e1.action,
    targetType: e1.target_type,
    targetId: e1.target_id,
    beforeState: e1.before_state,
    afterState: e1.after_state,
    traceId: e1.trace_id,
  });

  const e2 = {
    seq: 2,
    actor_id: 'admin-1',
    action: 'plan_granted',
    target_type: 'subscriptions',
    target_id: 'u-2',
    before_state: null,
    after_state: { planTier: 'pro' },
    trace_id: 'req-2',
    prev_hash: e1.entry_hash,
  };
  e2.entry_hash = computeAuditHash({
    prevHash: e2.prev_hash,
    actorId: e2.actor_id,
    action: e2.action,
    targetType: e2.target_type,
    targetId: e2.target_id,
    beforeState: e2.before_state,
    afterState: e2.after_state,
    traceId: e2.trace_id,
  });

  const govValid = new GovernanceService({ dbQuery: async () => ({ rows: [e1, e2] }) });
  const ok = await govValid.verifyAuditChain();
  assert.equal(ok.valid, true);
  assert.equal(ok.checked, 2);
  assert.equal(ok.headHash, e2.entry_hash);

  // Tamper after_state in entry 2
  const tampered = { ...e2, after_state: { planTier: 'elite' } };
  const govBad = new GovernanceService({ dbQuery: async () => ({ rows: [e1, tampered] }) });
  const bad = await govBad.verifyAuditChain();
  assert.equal(bad.valid, false);
  assert.equal(bad.brokenAtSeq, 2);
  assert.equal(bad.reason, 'entry_hash_mismatch');
});

test('RS256 JWT signing/verification + JWKS export rejects HS256 downgrade', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const token = signJwt(
    { id: 'user-rsa-1', email: 'rsa@example.com', name: 'RSA User', role: 'user' },
    { algorithm: 'RS256', privateKey, keyId: 'kid-test-1', expiresInSeconds: 300 }
  );
  const claims = verifyJwtSignatureAndClaims(token, 'unused-secret', {
    algorithm: 'RS256',
    publicKey,
  });
  assert.equal(claims.sub, 'user-rsa-1');

  const jwks = getPublicJwks({ jwtAlgorithm: 'RS256', jwtPublicKey: publicKey, jwtKeyId: 'kid-test-1' });
  assert.equal(jwks.keys.length, 1);
  assert.equal(jwks.keys[0].alg, 'RS256');
  assert.equal(jwks.keys[0].kid, 'kid-test-1');

  const hsToken = signJwt(
    { id: 'attacker', email: 'x@y.z', name: 'Attacker', role: 'admin' },
    { algorithm: 'HS256', secret: 'some-secret-long-enough-for-test-1234', expiresInSeconds: 300 }
  );
  assert.throws(
    () => verifyJwtSignatureAndClaims(hsToken, 'some-secret-long-enough-for-test-1234', { algorithm: 'RS256', publicKey }),
    /Unsupported JWT algorithm/
  );
});

test('AuthService.rotateRefreshToken rotates token and revokes family on replay', async () => {
  const rows = [];
  const invalidated = [];
  const dbQuery = async (sql, params = []) => {
    if (sql.includes('INSERT INTO refresh_tokens')) {
      rows.push({
        id: `rt-${rows.length + 1}`,
        user_id: params[0],
        family_id: params[1],
        token_hash: params[2],
        expires_at: params[3],
        revoked_at: null,
        replaced_by_hash: null,
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('SELECT id, user_id, family_id')) {
      const hit = rows.find((r) => r.token_hash === params[0]);
      return { rows: hit ? [hit] : [] };
    }
    if (sql.includes('SET revoked_at = NOW(), replaced_by_hash')) {
      const hit = rows.find((r) => r.id === params[0]);
      if (hit) { hit.revoked_at = new Date().toISOString(); hit.replaced_by_hash = params[1]; }
      return { rows: [], rowCount: hit ? 1 : 0 };
    }
    if (sql.includes('WHERE family_id = $1 AND revoked_at IS NULL')) {
      for (const r of rows) {
        if (r.family_id === params[0] && !r.revoked_at) r.revoked_at = new Date().toISOString();
      }
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  const auth = new AuthService({
    dbQuery,
    secret: 'unit-test-secret-0123456789abcdef',
    repo: {
      findById: async (id) => ({ id, email: 'u@test.com', name: 'Tester', role: 'user', is_active: true, plan_tier: 'pro' }),
    },
    cacheService: {
      del: async (k) => invalidated.push(k),
      publishInvalidation: async () => {},
    },
  });

  const initial = await auth.issueRefreshToken({ userId: 'u-123' });
  const rotated = await auth.rotateRefreshToken({ rawRefreshToken: initial.refreshToken });
  assert.ok(rotated.token);
  assert.notEqual(rotated.refreshToken, initial.refreshToken);

  // Replaying the already-rotated token triggers TOKEN_REUSE_DETECTED and revokes whole family
  await assert.rejects(
    () => auth.rotateRefreshToken({ rawRefreshToken: initial.refreshToken }),
    (err) => err.statusCode === 401 && err.code === 'TOKEN_REUSE_DETECTED'
  );
  assert.equal(rows.every((r) => Boolean(r.revoked_at)), true);
  assert.ok(invalidated.includes('auth:user:u-123'));
});

test('refundQuota decrements usage_daily and skips admin/service accounts', async () => {
  const calls = [];
  const dbQuery = async (sql, params) => {
    calls.push({ sql, params });
    return { rowCount: 1, rows: [{ used: 2 }] };
  };
  assert.equal(await refundQuota({ user: { id: 'u1', role: 'user' }, metric: 'chat_messages', dbQuery }), true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /GREATEST\(0, used - \$4\)/);

  assert.equal(await refundQuota({ user: { id: 'a1', role: 'admin' }, metric: 'chat_messages', dbQuery }), false);
  assert.equal(await refundQuota({ user: { id: 'service:cli', role: 'user' }, metric: 'chat_messages', dbQuery }), false);
  assert.equal(calls.length, 1);
});

test('FeatureFlagService middleware blocks disabled feature, allows admin bypass, and honors Pub/Sub', async () => {
  const handlers = [];
  let dbFlagValue = false;
  const cache = {
    subscribeInvalidation: (fn) => handlers.push(fn),
    publishInvalidation: async (type, payload) => handlers.forEach((h) => h({ type, payload })),
  };
  const svc = new FeatureFlagService({
    dbQuery: async () => ({ rows: [{ flagKey: 'advisor_enabled', enabled: dbFlagValue, description: 'paused' }] }),
    cacheService: cache,
  });

  const mw = svc.middleware('advisor_enabled', { allowAdminBypass: true });
  const resBlocked = mockRes();
  let nextCalled = false;
  await mw({ user: { role: 'user' }, traceId: 't1' }, resBlocked, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(resBlocked.statusCode, 503);
  assert.equal(resBlocked.body.code, 'FEATURE_DISABLED');

  const resAdmin = mockRes();
  await mw({ user: { role: 'admin' }, traceId: 't2' }, resAdmin, () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  // Simulate DB update + cross-replica Pub/Sub invalidation turning it back ON immediately (bypassing 15s TTL)
  dbFlagValue = true;
  await cache.publishInvalidation('feature_flag_updated', { flagKey: 'advisor_enabled', enabled: true });
  assert.equal(await svc.isEnabled('advisor_enabled'), true);
});

test('StreamBufferService replays events after lastEventId and isolates tenants', async () => {
  const sb = new StreamBufferService({ cacheService: { getRedisClient: () => null } });
  const runId = sb.createRunId('chat');
  const id1 = await sb.append({ runId, ownerUserId: 'user-a', event: 'start', data: { step: 1 } });
  await sb.append({ runId, ownerUserId: 'user-a', event: 'token', data: { delta: 'hi' } });

  const replay = await sb.readSince({ runId, ownerUserId: 'user-a', role: 'user', lastEventId: id1 });
  assert.equal(replay.found, true);
  assert.equal(replay.events.length, 1);
  assert.equal(replay.events[0].event, 'token');

  await assert.rejects(
    () => sb.readSince({ runId, ownerUserId: 'user-b', role: 'user', lastEventId: '0-0' }),
    (err) => err.statusCode === 403
  );

  const adminView = await sb.readSince({ runId, ownerUserId: 'admin-1', role: 'admin', lastEventId: '0-0' });
  assert.equal(adminView.events.length, 2);
});

test('metricsService.toPrometheusText emits counters, summaries, and PG pool gauges', () => {
  metricsService.inc('http2xx', 1);
  metricsService.observe('http', 42);
  const text = metricsService.toPrometheusText({ poolStats: { totalCount: 5, idleCount: 4, waitingCount: 0 } });
  assert.match(text, /dsa_uptime_seconds \d+/);
  assert.match(text, /# TYPE dsa_http2xx counter/);
  assert.match(text, /dsa_latency_http_ms\{quantile="0\.95"\} \d+/);
  assert.match(text, /dsa_pg_pool_connections\{state="total"\} 5/);
});

test('KeyRotator.applyRemoteCooldowns skips remotely benched keys', () => {
  const rotator = new KeyRotator(['k0', 'k1', 'k2']);
  rotator.applyRemoteCooldowns({ 0: Date.now() + 60_000, 2: Date.now() + 60_000 });
  const pick = rotator.next();
  assert.equal(pick.index, 1);
  assert.equal(pick.key, 'k1');
});

test('GovernanceService.processOutboxBatch completes, retries with backoff, and dead-letters', async () => {
  const updates = [];
  const claimedRows = [
    { id: 'o-ok', event_type: 'notify', attempts: 1, max_attempts: 3 },
    { id: 'o-retry', event_type: 'boom', attempts: 1, max_attempts: 3 },
    { id: 'o-dlq', event_type: 'boom', attempts: 3, max_attempts: 3 },
  ];
  const gov = new GovernanceService({
    dbQuery: async (sql, params) => {
      if (sql.includes('WITH next_rows')) return { rows: claimedRows };
      updates.push({ sql, params });
      return { rows: [], rowCount: 1 };
    },
  });
  const res = await gov.processOutboxBatch({
    handlers: {
      notify: async () => {},
      boom: async () => { throw new Error('downstream timeout'); },
    },
  });
  assert.deepEqual(res, { claimed: 3, completed: 1, retried: 1, deadLettered: 1 });
  assert.ok(updates.some((u) => u.params[0] === 'o-ok' && u.sql.includes("status = 'completed'")));
  assert.ok(updates.some((u) => u.params[0] === 'o-retry' && u.params[1] === 'pending'));
  assert.ok(updates.some((u) => u.params[0] === 'o-dlq' && u.params[1] === 'dead_letter'));
});

test('executeInRemoteSandbox safely disables when URL is unset', async () => {
  const out = await executeInRemoteSandbox({ code: 'print(1)', language: 'python' });
  assert.equal(out.executed, false);
  assert.equal(out.staticOnly, true);
  assert.equal(out.executionStatus, 'disabled');
});

test('McpTokenService hashes tokens, enforces per-tool scopes, and blocks revoked tokens', async () => {
  const store = [];
  const svc = new McpTokenService({
    dbQuery: async (sql, params = []) => {
      if (sql.includes('INSERT INTO mcp_tokens')) {
        const rec = {
          id: 'tok-1',
          user_id: params[0],
          name: params[1],
          token_prefix: params[2],
          token_hash: params[3],
          scopes: params[4],
          expires_at: params[5],
          revoked_at: null,
          rate_limit_per_min: 60,
          role: 'user',
          isActive: true,
        };
        store.push(rec);
        return { rows: [{ id: rec.id, name: rec.name, tokenPrefix: rec.token_prefix, scopes: rec.scopes, expiresAt: rec.expires_at }] };
      }
      if (sql.includes('FROM mcp_tokens t')) {
        const hit = store.find((r) => r.token_hash === params[0]);
        return {
          rows: hit
            ? [{ id: hit.id, userId: hit.user_id, name: hit.name, scopes: hit.scopes, expiresAt: hit.expires_at, revokedAt: hit.revoked_at, isActive: hit.isActive }]
            : [],
        };
      }
      if (sql.includes('SET revoked_at = NOW()')) {
        const hit = store.find((r) => r.id === params[0] && r.user_id === params[1] && !r.revoked_at);
        if (!hit) return { rowCount: 0, rows: [] };
        hit.revoked_at = new Date().toISOString();
        return { rowCount: 1, rows: [{ id: hit.id, revokedAt: hit.revoked_at }] };
      }
      return { rows: [], rowCount: 0 };
    },
  });

  const { token, record } = await svc.createToken({ userId: 'u-mcp-1', name: 'Cursor IDE', scopes: ['mcp:read'] });
  assert.ok(token.startsWith('dsa_mcp_'));
  assert.equal(store[0].token_hash, hashMcpToken(token));
  assert.notEqual(store[0].token_hash, token);

  const verified = await svc.verifyBearerToken(token);
  assert.equal(verified.userId, 'u-mcp-1');
  assert.doesNotThrow(() => svc.assertScopeForTool(verified, 'query_dsa_knowledge_base'));
  assert.throws(
    () => svc.assertScopeForTool(verified, 'search_my_notes'),
    (err) => err.statusCode === 403 && err.requiredScope === 'mcp:private_notes'
  );

  await svc.revokeToken({ userId: 'u-mcp-1', tokenId: record.id });
  await assert.rejects(() => svc.verifyBearerToken(token), /revoked/i);
});

test('OrgService enforces cross-org mentor isolation and returns anonymized summaries', async () => {
  const svc = new OrgService({
    dbQuery: async (sql, params = []) => {
      if (sql.includes('SELECT org_role FROM org_memberships')) {
        if (params[0] === 'org-1' && params[1] === 'mentor-1') return { rows: [{ org_role: 'mentor' }] };
        return { rows: [] };
      }
      if (sql.includes('AS "studentCount"')) return { rows: [{ studentCount: 12, avgXp: 450, avgStreakDays: 5.5 }] };
      if (sql.includes('AS "avgAccuracy"')) return { rows: [{ topic: 'dp', learners: 8, avgAccuracy: 0.42 }] };
      return { rows: [] };
    },
  });

  const ok = await svc.getAnonymizedCohortSummary({ orgId: 'org-1', actorUserId: 'mentor-1', actorRole: 'mentor' });
  assert.equal(ok.anonymized, true);
  assert.equal(ok.students.studentCount, 12);

  await assert.rejects(
    () => svc.getAnonymizedCohortSummary({ orgId: 'org-2', actorUserId: 'mentor-1', actorRole: 'mentor' }),
    (err) => err.statusCode === 403
  );
});

test('BillingService.reconcileSubscriptions detects remote status drift', async () => {
  const bill = new BillingService({
    stripeSecretKey: 'sk_test_fake_123456',
    dbQuery: async () => ({
      rows: [
        { id: 's1', user_id: 'u1', plan_tier: 'pro', status: 'active', provider: 'stripe', provider_subscription_id: 'sub_ok' },
        { id: 's2', user_id: 'u2', plan_tier: 'elite', status: 'active', provider: 'stripe', provider_subscription_id: 'sub_drift' },
        { id: 's3', user_id: 'u3', plan_tier: 'pro', status: 'active', provider: 'demo', provider_subscription_id: null },
      ],
    }),
    fetchImpl: async (url) => ({
      ok: true,
      json: async () => ({ status: url.includes('sub_drift') ? 'canceled' : 'active' }),
    }),
  });
  const rep = await bill.reconcileSubscriptions();
  assert.equal(rep.totalPaid, 3);
  assert.equal(rep.synced, 1);
  assert.equal(rep.skipped, 1);
  assert.equal(rep.drifted.length, 1);
  assert.equal(rep.drifted[0].userId, 'u2');
});

test('GovernanceService.replayWebhookDlqEntry marks replayed on success and increments attempts on failure', async () => {
  const updates = [];
  const gov = new GovernanceService({
    dbQuery: async (sql, params) => {
      if (sql.includes('SELECT id, provider')) {
        return { rows: [{ id: params[0], provider: 'stripe', rawBody: '{}', headersRedacted: {}, attempts: 1, status: 'failed' }] };
      }
      updates.push({ sql, params });
      return { rowCount: 1, rows: [] };
    },
  });
  const ok = await gov.replayWebhookDlqEntry({ id: 'dlq-1', handler: async () => ({ processed: true }) });
  assert.equal(ok.status, 'replayed');
  assert.ok(updates.some((u) => u.sql.includes("status = 'replayed'")));

  await assert.rejects(
    () => gov.replayWebhookDlqEntry({ id: 'dlq-1', handler: async () => { throw new Error('bad sig'); } }),
    (err) => err.statusCode === 502
  );
  assert.ok(updates.some((u) => u.sql.includes('attempts = attempts + 1, error_message')));
});

test('sandboxServer enforces bearer token auth on /v1/execute and serves /healthz', async () => {
  const srv = createSandboxHttpServer({
    authToken: 'secret-plane-token',
    runner: async ({ language }) => ({ executed: false, executionStatus: 'disabled', language, staticOnly: true }),
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const { port } = srv.address();
  try {
    const hz = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(hz.status, 200);
    const unauth = await fetch(`http://127.0.0.1:${port}/v1/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'print(1)', language: 'python' }),
    });
    assert.equal(unauth.status, 401);
    const ok = await fetch(`http://127.0.0.1:${port}/v1/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-plane-token' },
      body: JSON.stringify({ code: 'print(1)', language: 'python' }),
    });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).language, 'python');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});
