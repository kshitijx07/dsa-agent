import crypto from 'node:crypto';
import { query as pgQuery, withTransaction } from '../db/pool.js';
import { estimateCostUsdMicros } from '../config/modelPricing.js';
import { metricsService } from './metricsService.js';
import { logger } from '../core/utils/logger.js';

export const GENESIS_HASH = '0'.repeat(64);

function isUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ''));
}

export function computeAuditHash({ prevHash = GENESIS_HASH, actorId, action, targetType, targetId, beforeState, afterState, traceId }) {
  const canonical = JSON.stringify({
    prevHash,
    actorId: String(actorId || ''),
    action: String(action || ''),
    targetType: String(targetType || ''),
    targetId: targetId ? String(targetId) : null,
    beforeState: beforeState ?? null,
    afterState: afterState ?? null,
    traceId: traceId ? String(traceId) : null,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function redactHeaders(headers = {}) {
  const out = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const lk = k.toLowerCase();
    if (lk === 'authorization' || lk === 'cookie' || lk.includes('secret')) continue;
    out[k] = String(v).slice(0, 120);
  }
  return out;
}

export class GovernanceService {
  constructor(deps = {}) {
    this.hasCustomDbQuery = Boolean(deps.dbQuery);
    this.dbQuery = deps.dbQuery || pgQuery;
    this.withTx = deps.withTransaction || (deps.dbQuery ? (fn) => fn({ query: deps.dbQuery }) : withTransaction);
  }

  // --- 1. Immutable Hash-Chained Audit Trail ---
  async appendAuditLog({ actorId, action, targetType, targetId = null, beforeState = null, afterState = null, ipAddress = null, traceId = null }) {
    try {
      return await this.withTx(async (client) => {
        // Serialize hash-chain appends so concurrent admins never fork prev_hash.
        await client.query(`SELECT pg_advisory_xact_lock(hashtext('dsa_admin_audit_chain'))`);
        const prevRes = await client.query(`SELECT entry_hash FROM admin_audit_trail ORDER BY seq DESC LIMIT 1`);
        const prevHash = prevRes.rows[0]?.entry_hash || GENESIS_HASH;
        const entryHash = computeAuditHash({ prevHash, actorId, action, targetType, targetId, beforeState, afterState, traceId });
        const ins = await client.query(
          `INSERT INTO admin_audit_trail (
             actor_id, action, target_type, target_id, before_state, after_state, ip_address, trace_id, prev_hash, entry_hash
           )
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9, $10)
           RETURNING seq, id, prev_hash AS "prevHash", entry_hash AS "entryHash", created_at AS "createdAt"`,
          [
            String(actorId || 'system'),
            String(action),
            String(targetType),
            targetId ? String(targetId) : null,
            beforeState !== null ? JSON.stringify(beforeState) : null,
            afterState !== null ? JSON.stringify(afterState) : null,
            ipAddress ? String(ipAddress).slice(0, 80) : null,
            traceId ? String(traceId).slice(0, 120) : null,
            prevHash,
            entryHash,
          ]
        );
        return ins.rows[0];
      });
    } catch (err) {
      logger.warn({ event: 'admin_audit_append_failed', action, error: err.message });
      return null;
    }
  }

  async verifyAuditChain(limit = 500) {
    const res = await this.dbQuery(
      `SELECT seq, actor_id, action, target_type, target_id, before_state, after_state, trace_id, prev_hash, entry_hash
       FROM admin_audit_trail
       ORDER BY seq ASC
       LIMIT $1`,
      [Math.max(1, Math.min(5000, Number(limit) || 500))]
    );
    const rows = res.rows || [];
    let expectedPrev = GENESIS_HASH;
    for (const row of rows) {
      if (row.prev_hash !== expectedPrev) {
        return { valid: false, checked: Number(row.seq), brokenAtSeq: Number(row.seq), reason: 'prev_hash_mismatch' };
      }
      const recomputed = computeAuditHash({
        prevHash: row.prev_hash,
        actorId: row.actor_id,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        beforeState: row.before_state,
        afterState: row.after_state,
        traceId: row.trace_id,
      });
      if (recomputed !== row.entry_hash) {
        return { valid: false, checked: Number(row.seq), brokenAtSeq: Number(row.seq), reason: 'entry_hash_mismatch' };
      }
      expectedPrev = row.entry_hash;
    }
    return { valid: true, checked: rows.length, brokenAtSeq: null, headHash: expectedPrev };
  }

  async listAuditTrail(limit = 30) {
    const res = await this.dbQuery(
      `SELECT seq, actor_id AS "actorId", action, target_type AS "targetType", target_id AS "targetId",
              before_state AS "beforeState", after_state AS "afterState", trace_id AS "traceId",
              LEFT(entry_hash, 12) AS "hashPrefix", created_at AS "createdAt"
       FROM admin_audit_trail
       ORDER BY seq DESC
       LIMIT $1`,
      [Math.max(1, Math.min(200, Number(limit) || 30))]
    );
    return res.rows || [];
  }

  // --- 2. AI Token & Cost Accounting Ledger (FinOps) ---
  async recordAiUsage({ traceId = null, userId = null, planTier = 'free', provider = 'gemini', model = 'unknown', nodeName = 'general', inputTokens = 0, outputTokens = 0, totalTokens = 0, cachedTokens = 0, latencyMs = 0, status = 'ok' }) {
    const costMicros = estimateCostUsdMicros({ model, inputTokens, outputTokens, totalTokens });
    metricsService.inc('aiCostUsdMicros', costMicros);
    if (process.env.NODE_TEST_CONTEXT && !this.hasCustomDbQuery) {
      return { costMicros };
    }
    try {
      await this.dbQuery(
        `INSERT INTO ai_usage_ledger (
           trace_id, user_id, plan_tier, provider, model, node_name,
           input_tokens, output_tokens, total_tokens, cached_tokens, estimated_cost_usd_micros, latency_ms, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          traceId ? String(traceId).slice(0, 120) : null,
          isUuid(userId) ? userId : null,
          String(planTier || 'free'),
          String(provider || 'gemini'),
          String(model || 'unknown'),
          String(nodeName || 'general'),
          Math.max(0, Math.round(Number(inputTokens) || 0)),
          Math.max(0, Math.round(Number(outputTokens) || 0)),
          Math.max(0, Math.round(Number(totalTokens) || (Number(inputTokens) || 0) + (Number(outputTokens) || 0))),
          Math.max(0, Math.round(Number(cachedTokens) || 0)),
          costMicros,
          Math.max(0, Math.round(Number(latencyMs) || 0)),
          String(status || 'ok'),
        ]
      );
    } catch {
      // Non-fatal in offline/test runs without ledger table
    }
    return { costMicros };
  }

  async getUnitEconomics() {
    const [aiRes, revRes, outboxRes, dlqRes] = await Promise.all([
      this.dbQuery(
        `SELECT plan_tier AS "planTier",
                COUNT(*)::int AS calls,
                COALESCE(SUM(total_tokens), 0)::bigint AS "totalTokens",
                COALESCE(SUM(estimated_cost_usd_micros), 0)::bigint AS "costUsdMicros",
                COALESCE(AVG(latency_ms), 0)::int AS "avgLatencyMs"
         FROM ai_usage_ledger
         WHERE created_at >= NOW() - INTERVAL '30 days'
         GROUP BY plan_tier`
      ),
      this.dbQuery(
        `SELECT plan_tier AS "planTier",
                COALESCE(SUM(amount_cents) FILTER (WHERE provider IN ('stripe', 'razorpay')), 0)::bigint AS "liveCents",
                COALESCE(SUM(amount_cents) FILTER (WHERE provider IN ('demo', 'razorpay_sandbox')), 0)::bigint AS "sandboxCents"
         FROM billing_events
         WHERE event_type = 'checkout_completed' AND created_at >= NOW() - INTERVAL '30 days'
         GROUP BY plan_tier`
      ),
      this.dbQuery(`SELECT status, COUNT(*)::int AS count FROM outbox_events GROUP BY status`),
      this.dbQuery(`SELECT status, COUNT(*)::int AS count FROM webhook_dlq GROUP BY status`),
    ]);

    const tiers = ['free', 'pro', 'elite'];
    const byTier = tiers.map((tier) => {
      const a = (aiRes.rows || []).find((r) => r.planTier === tier) || {};
      const r = (revRes.rows || []).find((x) => x.planTier === tier) || {};
      const costUsd = Number(a.costUsdMicros || 0) / 1_000_000;
      const liveRevenueUsd = Number(r.liveCents || 0) / 100;
      const sandboxRevenueUsd = Number(r.sandboxCents || 0) / 100;
      return {
        planTier: tier,
        calls: Number(a.calls || 0),
        totalTokens: Number(a.totalTokens || 0),
        avgLatencyMs: Number(a.avgLatencyMs || 0),
        aiCostUsd: Number(costUsd.toFixed(6)),
        liveRevenueUsd: Number(liveRevenueUsd.toFixed(2)),
        sandboxRevenueUsd: Number(sandboxRevenueUsd.toFixed(2)),
      };
    });

    const outboxCounts = {};
    for (const row of outboxRes.rows || []) outboxCounts[row.status] = Number(row.count);
    const webhookDlqCounts = {};
    for (const row of dlqRes.rows || []) webhookDlqCounts[row.status] = Number(row.count);

    return { windowDays: 30, byTier, outbox: outboxCounts, webhookDlq: webhookDlqCounts };
  }

  // --- 3. Transactional Outbox Pattern + Exponential Backoff + DLQ ---
  async enqueueOutboxEvent({ eventKey, eventType, aggregateId = null, payload = {}, maxAttempts = 5 }, client = null) {
    const q = client?.query ? client.query.bind(client) : this.dbQuery;
    const res = await q(
      `INSERT INTO outbox_events (event_key, event_type, aggregate_id, payload, max_attempts)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (event_key) DO NOTHING
       RETURNING id, event_key AS "eventKey", event_type AS "eventType", status`,
      [String(eventKey), String(eventType), aggregateId ? String(aggregateId) : null, JSON.stringify(payload || {}), maxAttempts]
    );
    return res.rows[0] || null;
  }

  async processOutboxBatch({ batchSize = 10, handlers = {} } = {}) {
    const claimed = await this.withTx(async (client) => {
      const res = await client.query(
        `WITH next_rows AS (
           SELECT id FROM outbox_events
           WHERE status = 'pending' AND next_retry_at <= NOW()
           ORDER BY created_at ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE outbox_events o
         SET status = 'processing', attempts = o.attempts + 1, locked_at = NOW()
         FROM next_rows
         WHERE o.id = next_rows.id
         RETURNING o.*`,
        [Math.max(1, Math.min(50, Number(batchSize) || 10))]
      );
      return res.rows || [];
    });

    let completed = 0;
    let retried = 0;
    let deadLettered = 0;
    for (const evt of claimed) {
      const handler = handlers[evt.event_type];
      try {
        if (typeof handler === 'function') await handler(evt);
        await this.dbQuery(
          `UPDATE outbox_events SET status = 'completed', processed_at = NOW(), last_error = NULL WHERE id = $1`,
          [evt.id]
        );
        completed += 1;
        metricsService.inc('outboxProcessed');
      } catch (err) {
        const isDead = Number(evt.attempts) >= Number(evt.max_attempts || 5);
        const backoffSec = Math.min(3600, Math.pow(2, Number(evt.attempts)) * 15);
        await this.dbQuery(
          `UPDATE outbox_events
           SET status = $2,
               last_error = $3,
               next_retry_at = NOW() + ($4 || ' seconds')::interval
           WHERE id = $1`,
          [evt.id, isDead ? 'dead_letter' : 'pending', String(err.message).slice(0, 500), String(backoffSec)]
        );
        if (isDead) {
          deadLettered += 1;
          metricsService.inc('outboxDeadLetter');
        } else {
          retried += 1;
        }
      }
    }
    return { claimed: claimed.length, completed, retried, deadLettered };
  }

  // --- 4. Payment Webhook Dead-Letter Queue (DLQ) ---
  async recordWebhookDlq({ provider, eventId = null, eventType = null, headers = {}, rawBody = '', errorMessage = '' }) {
    metricsService.inc('webhookDlq');
    try {
      const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
      const res = await this.dbQuery(
        `INSERT INTO webhook_dlq (provider, event_id, event_type, headers_redacted, raw_body, error_message)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6)
         RETURNING id, provider, status`,
        [
          String(provider),
          eventId ? String(eventId) : null,
          eventType ? String(eventType) : null,
          JSON.stringify(redactHeaders(headers)),
          bodyStr.slice(0, 20000),
          String(errorMessage || '').slice(0, 500),
        ]
      );
      return res.rows[0];
    } catch {
      return null;
    }
  }

  async listWebhookDlq(limit = 25) {
    const res = await this.dbQuery(
      `SELECT id, provider, event_id AS "eventId", event_type AS "eventType",
              error_message AS "errorMessage", attempts, status, replayed_at AS "replayedAt", created_at AS "createdAt"
       FROM webhook_dlq
       ORDER BY created_at DESC
       LIMIT $1`,
      [Math.max(1, Math.min(100, Number(limit) || 25))]
    );
    return res.rows || [];
  }

  async replayWebhookDlqEntry({ id, handler }) {
    const res = await this.dbQuery(
      `SELECT id, provider, event_id AS "eventId", event_type AS "eventType",
              headers_redacted AS "headersRedacted", raw_body AS "rawBody", attempts, status
       FROM webhook_dlq WHERE id = $1 LIMIT 1`,
      [id]
    );
    const row = res.rows[0];
    if (!row) {
      throw Object.assign(new Error('Webhook DLQ entry not found.'), { statusCode: 404 });
    }
    if (typeof handler !== 'function') {
      throw Object.assign(new Error('No replay handler registered for this webhook provider.'), { statusCode: 400 });
    }
    try {
      const outcome = await handler(row);
      await this.dbQuery(
        `UPDATE webhook_dlq SET status = 'replayed', attempts = attempts + 1, replayed_at = NOW() WHERE id = $1`,
        [id]
      );
      return { id, status: 'replayed', provider: row.provider, outcome };
    } catch (err) {
      await this.dbQuery(
        `UPDATE webhook_dlq SET attempts = attempts + 1, error_message = $2 WHERE id = $1`,
        [id, String(err.message || '').slice(0, 500)]
      );
      throw Object.assign(new Error(`Replay failed: ${err.message}`), { statusCode: 502 });
    }
  }
}

export const governanceService = new GovernanceService();
