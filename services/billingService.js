import crypto from 'node:crypto';
import config from '../config/index.js';
import { query as pgQuery, withTransaction } from '../db/pool.js';
import {
  PLAN_ORDER,
  VALID_ROLES,
  normalizePlanTier,
  priceCentsFor,
  listPublicPlans,
  getPlanConfig,
  resolveEffectivePlan,
} from '../config/plans.js';
import { ACTIVE_PLANS, readUsageSummary } from '../backend/middleware/entitlements.js';
import { resetRateLimitForUser } from '../backend/middleware/rateLimiter.js';
import { cacheService } from './cacheService.js';
import { governanceService } from './governanceService.js';
import { logger } from '../core/utils/logger.js';

export const ALLOWED_RAZORPAY_ORIGINS = Object.freeze([
  'https://razorpay-mock-api.mock.beeceptor.com',
  'https://api.razorpay.com',
]);

export function validateRazorpayBaseUrl(rawUrl) {
  const clean = String(rawUrl || 'https://razorpay-mock-api.mock.beeceptor.com').replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw Object.assign(new Error('Invalid RAZORPAY_API_BASE URL.'), { statusCode: 400 });
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_RAZORPAY_ORIGINS.includes(parsed.origin)) {
    throw Object.assign(
      new Error(`Disallowed Razorpay API origin '${parsed.origin}'. Allowed: ${ALLOWED_RAZORPAY_ORIGINS.join(', ')}`),
      { statusCode: 400 }
    );
  }
  return parsed.origin;
}

function timingSafeHexEqual(expectedHex, actualHex) {
  if (!expectedHex || !actualHex) return false;
  try {
    const a = Buffer.from(String(expectedHex), 'hex');
    const b = Buffer.from(String(actualHex), 'hex');
    return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyRazorpayWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader || !rawBody) return false;
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return timingSafeHexEqual(expected, signatureHeader);
}

export function verifyRazorpayPaymentSignature({ orderId, paymentId, signature, keySecret }) {
  if (!keySecret || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`, 'utf8').digest('hex');
  return timingSafeHexEqual(expected, signature);
}

/**
 * Verifies Stripe-Signature header (`t=<ts>,v1=<hex>`) using constant-time HMAC-SHA256.
 * Rejects stale timestamps (> 5 minutes) to prevent replay attacks.
 */
export function verifyStripeWebhookSignature(rawBody, signatureHeader, secret, nowMs = Date.now(), toleranceSeconds = 300) {
  if (!secret || !signatureHeader || !rawBody) return false;
  const parts = String(signatureHeader)
    .split(',')
    .map((p) => p.trim().split('='));
  const tsPart = parts.find(([k]) => k === 't');
  const v1Sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!tsPart || !tsPart[1] || v1Sigs.length === 0) return false;

  const timestamp = Number(tsPart[1]);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - timestamp) > toleranceSeconds) return false;

  const signedPayload = `${timestamp}.${Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)}`;
  const expectedHex = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  return v1Sigs.some((sig) => {
    try {
      const actualBuf = Buffer.from(sig, 'hex');
      return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
    } catch {
      return false;
    }
  });
}

function periodEndForCycle(cycle, now = new Date()) {
  const days = cycle === 'annual' ? 365 : 30;
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

export class BillingService {
  constructor(deps = {}) {
    this.dbQuery = deps.dbQuery || pgQuery;
    this.isMockDb = Boolean(deps.dbQuery);
    this.withTx = deps.withTransaction || (deps.dbQuery ? (fn) => fn({ query: deps.dbQuery }) : withTransaction);
    this.plans = deps.plans || ACTIVE_PLANS;
    this.billingMode = deps.billingMode || config.billingMode || 'demo';
    this.razorpayApiBase = validateRazorpayBaseUrl(deps.razorpayApiBase ?? config.razorpayApiBase);
    this.razorpayKeyId = deps.razorpayKeyId ?? config.razorpayKeyId;
    this.razorpayKeySecret = deps.razorpayKeySecret ?? config.razorpayKeySecret;
    this.razorpayWebhookSecret = deps.razorpayWebhookSecret ?? config.razorpayWebhookSecret;
    this.stripeSecretKey = deps.stripeSecretKey ?? config.stripeSecretKey;
    this.stripeWebhookSecret = deps.stripeWebhookSecret ?? config.stripeWebhookSecret;
    this.fetchImpl = deps.fetchImpl || globalThis.fetch;
    this.governance = deps.governanceService || governanceService;
    this.onPlanChanged = deps.onPlanChanged || (async (uid) => {
      await resetRateLimitForUser(uid);
      await cacheService.del(`auth:user:${uid}`);
      await cacheService.publishInvalidation('auth_cache_invalidate', { userId: uid });
    });
  }

  _isSandboxMode() {
    if (this.billingMode === 'razorpay_sandbox') return true;
    if (this.billingMode === 'stripe' && this.stripeSecretKey) return false;
    if (this.billingMode === 'razorpay' && this.razorpayKeyId && this.razorpayKeySecret) return false;
    return true;
  }

  getPublicCatalog() {
    return {
      billingMode: this.billingMode,
      isDemoBilling: this._isSandboxMode(),
      razorpaySandboxUrl: this.billingMode === 'razorpay_sandbox' ? this.razorpayApiBase : null,
      plans: listPublicPlans(this.plans),
    };
  }

  async _razorpayRequest(apiPath, { method = 'POST', body = null, timeoutMs = 6000 } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = { 'Content-Type': 'application/json' };
    if (this.razorpayKeyId && this.razorpayKeySecret) {
      headers.Authorization = `Basic ${Buffer.from(`${this.razorpayKeyId}:${this.razorpayKeySecret}`).toString('base64')}`;
    }
    try {
      const resp = await this.fetchImpl(`${this.razorpayApiBase}${apiPath}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await resp.text().catch(() => '');
      let data = null;
      if (text && text.trim()) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }
      return {
        ok: resp.ok,
        status: resp.status,
        data,
        emptyBody: !text || !text.trim(),
      };
    } catch (err) {
      return { ok: false, status: 0, data: null, emptyBody: true, error: err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Transitions ended paid subscriptions (current_period_end <= NOW()) back to 'free' with
   * status = 'expired', records a 'plan_expired' ledger event, and immediately resets each
   * user's Redis/memory rate-limit bucket so normal base limits apply on the next request.
   */
  async expireEndedSubscriptions({ userId = null } = {}) {
    const expired = await this.withTx(async (client) => {
      const selSql = userId
        ? `SELECT id, user_id, plan_tier, billing_cycle, provider, current_period_end
           FROM subscriptions
           WHERE user_id = $1 AND plan_tier <> 'free'
             AND current_period_end IS NOT NULL AND current_period_end <= NOW()
           FOR UPDATE SKIP LOCKED`
        : `SELECT id, user_id, plan_tier, billing_cycle, provider, current_period_end
           FROM subscriptions
           WHERE plan_tier <> 'free'
             AND current_period_end IS NOT NULL AND current_period_end <= NOW()
           FOR UPDATE SKIP LOCKED`;
      const sel = await client.query(selSql, userId ? [userId] : []);
      if (!sel.rows?.length) return [];

      const downgraded = [];
      for (const row of sel.rows) {
        await client.query(
          `UPDATE subscriptions
           SET plan_tier = 'free',
               billing_cycle = 'none',
               status = 'expired',
               cancel_at_period_end = FALSE,
               updated_at = NOW()
           WHERE id = $1`,
          [row.id]
        );
        const eventKey = `expire:${row.id}:${new Date(row.current_period_end).toISOString()}`;
        await client.query(
          `INSERT INTO billing_events (
             event_key, user_id, subscription_id, event_type, plan_tier, billing_cycle,
             amount_cents, currency, provider, payload
           )
           VALUES ($1, $2, $3, 'plan_expired', 'free', 'none', 0, 'USD', $4, $5::jsonb)
           ON CONFLICT (event_key) DO NOTHING`,
          [
            eventKey,
            row.user_id,
            row.id,
            row.provider || 'demo',
            JSON.stringify({ previousPlanTier: row.plan_tier, previousPeriodEnd: row.current_period_end }),
          ]
        );
        if (!this.isMockDb) {
          await this.governance.enqueueOutboxEvent(
            {
              eventKey: `plan_changed:${eventKey}`,
              eventType: 'plan_changed',
              aggregateId: row.user_id,
              payload: { userId: row.user_id, previousPlanTier: row.plan_tier, planTier: 'free', reason: 'expired' },
            },
            client
          );
        }
        downgraded.push({ userId: row.user_id, previousPlanTier: row.plan_tier });
      }
      return downgraded;
    });

    for (const item of expired) {
      await Promise.resolve(this.onPlanChanged(item.userId)).catch(() => {});
      if (!this.isMockDb) {
        await this.governance.appendAuditLog({
          actorId: 'system:expiry_sweeper',
          action: 'subscription_expired',
          targetType: 'subscription',
          targetId: item.userId,
          beforeState: { planTier: item.previousPlanTier },
          afterState: { planTier: 'free', status: 'expired' },
        });
      }
      logger.info({ event: 'subscription_expired_to_free', userId: item.userId, previousPlanTier: item.previousPlanTier });
    }
    return { expiredCount: expired.length, users: expired };
  }

  async getSubscriptionForUser(user) {
    if (!user?.id || String(user.id).startsWith('service:')) {
      const eff = resolveEffectivePlan(user, this.plans);
      return {
        subscription: {
          planTier: eff,
          effectivePlan: eff,
          rateLimitPerMinute: getPlanConfig(eff, this.plans).limits.rateLimitPerMinute,
          billingCycle: 'none',
          status: 'active',
          provider: 'admin_grant',
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        },
        usage: await readUsageSummary({ user, dbQuery: this.dbQuery, cfgPlans: this.plans }),
        billingMode: this.billingMode,
      };
    }

    // Lazy DB transition if this user's paid period already ended.
    await this.expireEndedSubscriptions({ userId: user.id }).catch(() => {});

    const res = await this.dbQuery(
      `SELECT id, user_id, plan_tier, billing_cycle, status, provider,
              current_period_start, current_period_end, cancel_at_period_end, updated_at
       FROM subscriptions WHERE user_id = $1 LIMIT 1`,
      [user.id]
    );
    const row = res.rows[0] || null;
    const rawTier = row?.plan_tier || 'free';
    const status = row?.status || 'active';
    const effectivePlan = resolveEffectivePlan({ ...user, planTier: rawTier, planStatus: status, currentPeriodEnd: row?.current_period_end }, this.plans);
    const planCfg = getPlanConfig(effectivePlan, this.plans);
    const usage = await readUsageSummary({
      user: { ...user, planTier: rawTier, planStatus: status, currentPeriodEnd: row?.current_period_end },
      dbQuery: this.dbQuery,
      cfgPlans: this.plans,
    });

    return {
      subscription: {
        id: row?.id || null,
        planTier: rawTier,
        effectivePlan,
        planName: planCfg.name,
        rateLimitPerMinute: planCfg.limits.rateLimitPerMinute,
        billingCycle: row?.billing_cycle || 'none',
        status,
        provider: row?.provider || this.billingMode,
        currentPeriodStart: row?.current_period_start || null,
        currentPeriodEnd: row?.current_period_end || null,
        cancelAtPeriodEnd: Boolean(row?.cancel_at_period_end),
        updatedAt: row?.updated_at || null,
      },
      usage,
      billingMode: this.billingMode,
      isDemoBilling: this._isSandboxMode(),
    };
  }

  async _upsertSubscriptionAndEvent({
    userId,
    planTier,
    billingCycle,
    status = 'active',
    provider = 'demo',
    providerCustomerId = null,
    providerSubscriptionId = null,
    eventKey,
    eventType,
    amountCents = 0,
    payload = {},
    periodEndOverride = null,
  }) {
    const periodEnd = planTier === 'free' ? null : (periodEndOverride || periodEndForCycle(billingCycle));
    const sub = await this.withTx(async (client) => {
      const subRes = await client.query(
        `INSERT INTO subscriptions (
           user_id, plan_tier, billing_cycle, status, provider,
           provider_customer_id, provider_subscription_id,
           current_period_start, current_period_end, cancel_at_period_end, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), $8, FALSE, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           plan_tier = EXCLUDED.plan_tier,
           billing_cycle = EXCLUDED.billing_cycle,
           status = EXCLUDED.status,
           provider = EXCLUDED.provider,
           provider_customer_id = COALESCE(EXCLUDED.provider_customer_id, subscriptions.provider_customer_id),
           provider_subscription_id = COALESCE(EXCLUDED.provider_subscription_id, subscriptions.provider_subscription_id),
           current_period_start = NOW(),
           current_period_end = EXCLUDED.current_period_end,
           cancel_at_period_end = FALSE,
           updated_at = NOW()
         RETURNING id, user_id, plan_tier, billing_cycle, status, provider, current_period_start, current_period_end, cancel_at_period_end`,
        [userId, planTier, billingCycle, status, provider, providerCustomerId, providerSubscriptionId, periodEnd]
      );
      const sub = subRes.rows[0];
      await client.query(
        `INSERT INTO billing_events (
           event_key, user_id, subscription_id, event_type, plan_tier, billing_cycle,
           amount_cents, currency, provider, payload
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'USD', $8, $9::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          eventKey,
          userId,
          sub?.id || null,
          eventType,
          planTier,
          billingCycle,
          amountCents,
          provider,
          JSON.stringify(payload || {}),
        ]
      );
      return sub;
    });
    // Reset rate-limit bucket immediately so upgraded/downgraded limits take effect on the very next call.
    await Promise.resolve(this.onPlanChanged(userId)).catch(() => {});
    return sub;
  }

  _stripePriceIdFor(planTier, billingCycle) {
    const key = `stripePrice${planTier[0].toUpperCase()}${planTier.slice(1)}${billingCycle[0].toUpperCase()}${billingCycle.slice(1)}`;
    return config[key] || '';
  }

  async createCheckout({ user, planTier, billingCycle = 'monthly', idempotencyKey = '' }) {
    if (!user?.id || String(user.id).startsWith('service:')) {
      throw Object.assign(new Error('Sign in with a personal account to change subscription plans.'), { statusCode: 400 });
    }
    const cleanTier = normalizePlanTier(planTier);
    if (!PLAN_ORDER.includes(cleanTier)) {
      throw Object.assign(new Error('Invalid plan tier.'), { statusCode: 400 });
    }
    const cleanCycle = cleanTier === 'free' ? 'none' : (billingCycle === 'annual' ? 'annual' : 'monthly');
    const amountCents = cleanTier === 'free' ? 0 : priceCentsFor(cleanTier, cleanCycle, this.plans);

    // Razorpay Virtual Sandbox (Beeceptor) or Live Razorpay Orders + Subscriptions API
    if ((this.billingMode === 'razorpay_sandbox' || this.billingMode === 'razorpay') && cleanTier !== 'free') {
      const isLiveRzp = this.billingMode === 'razorpay';
      if (isLiveRzp && (!this.razorpayKeyId || !this.razorpayKeySecret)) {
        throw Object.assign(new Error('Live Razorpay keys are not configured.'), { statusCode: 503 });
      }
      const nowSec = Math.floor(Date.now() / 1000);
      const periodSec = cleanCycle === 'annual' ? 365 * 86400 : 30 * 86400;
      const receipt = `rcpt_${String(user.id).slice(0, 8)}_${Date.now()}`;
      const notes = { notes_key_1: `plan:${cleanTier}`, notes_key_2: `cycle:${cleanCycle}` };

      const [custRes, orderRes, subRes] = await Promise.all([
        this._razorpayRequest('/v1/customers', {
          method: 'POST',
          body: {
            name: String(user.name || 'DSA Learner').slice(0, 60),
            email: String(user.email || 'learner@example.com'),
            contact: '9999999999',
            fail_existing: '0',
            gstin: '',
            notes,
          },
        }),
        this._razorpayRequest('/v1/orders', {
          method: 'POST',
          body: { amount: amountCents, currency: 'USD', receipt, notes },
        }),
        this._razorpayRequest('/v1/subscriptions', {
          method: 'POST',
          body: {
            plan_id: `plan_${cleanTier}_${cleanCycle}`,
            total_count: cleanCycle === 'annual' ? 1 : 12,
            customer_notify: 1,
            quantity: 1,
            start_at: nowSec + 60,
            expire_by: nowSec + periodSec,
            addons: [],
            offer_id: '',
            notes,
          },
        }),
      ]);

      if (isLiveRzp && !orderRes.ok) {
        throw Object.assign(new Error(orderRes.data?.error?.description || 'Failed to create Razorpay order.'), { statusCode: 502 });
      }

      const shortRand = crypto.randomBytes(6).toString('hex');
      const customerId = custRes.data?.id || `cust_sbx_${shortRand}`;
      const orderId = orderRes.data?.id || `order_sbx_${shortRand}`;
      const subscriptionId = subRes.data?.id || `sub_sbx_${shortRand}`;
      const provider = isLiveRzp ? 'razorpay' : 'razorpay_sandbox';

      // Record pending order so verifyRazorpayCheckout validates ownership & exact price server-side.
      await this.dbQuery(
        `INSERT INTO billing_events (event_key, user_id, event_type, plan_tier, billing_cycle, amount_cents, currency, provider, payload)
         VALUES ($1, $2, 'order_created', $3, $4, $5, 'USD', $6, $7::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `rzp_order:${orderId}`,
          user.id,
          cleanTier,
          cleanCycle,
          amountCents,
          provider,
          JSON.stringify({
            orderId,
            customerId,
            subscriptionId,
            receipt,
            sandboxBaseUrl: this.razorpayApiBase,
            gatewayStatus: {
              customers: custRes.status,
              orders: orderRes.status,
              subscriptions: subRes.status,
            },
          }),
        ]
      );

      logger.info({
        event: 'razorpay_order_created',
        userId: user.id,
        provider,
        orderId,
        statuses: { customers: custRes.status, orders: orderRes.status, subscriptions: subRes.status },
      });

      return {
        mode: provider,
        isDemoBilling: !isLiveRzp,
        orderId,
        customerId,
        subscriptionId,
        keyId: this.razorpayKeyId || 'rzp_test_sandbox_demo',
        amountCents,
        currency: 'USD',
        planTier: cleanTier,
        planName: getPlanConfig(cleanTier, this.plans).name,
        billingCycle: cleanCycle,
        sandboxBaseUrl: this.razorpayApiBase,
        gatewayStatus: {
          customers: custRes.status,
          orders: orderRes.status,
          subscriptions: subRes.status,
        },
        message: isLiveRzp
          ? 'Razorpay order created. Complete payment to activate your plan.'
          : 'Razorpay Sandbox order created via virtual mock API. Simulate payment success or failure below (no real charge).',
      };
    }

    // Live Stripe Checkout Session adapter when configured
    if (this.billingMode === 'stripe' && this.stripeSecretKey && cleanTier !== 'free') {
      const priceId = this._stripePriceIdFor(cleanTier, cleanCycle);
      if (!priceId) {
        throw Object.assign(new Error(`Stripe price ID not configured for ${cleanTier} (${cleanCycle}).`), { statusCode: 503 });
      }
      const body = new URLSearchParams({
        mode: 'subscription',
        'line_items[0][price]': priceId,
        'line_items[0][quantity]': '1',
        success_url: `${config.appBaseUrl}/plans?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${config.appBaseUrl}/plans?checkout=canceled`,
        client_reference_id: String(user.id),
        'metadata[userId]': String(user.id),
        'metadata[planTier]': cleanTier,
        'metadata[billingCycle]': cleanCycle,
      });
      const resp = await this.fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.url) {
        throw Object.assign(new Error(data?.error?.message || 'Failed to create Stripe Checkout session.'), { statusCode: 502 });
      }
      return {
        mode: 'stripe',
        isDemoBilling: false,
        checkoutUrl: data.url,
        sessionId: data.id,
        planTier: cleanTier,
        billingCycle: cleanCycle,
        amountCents,
      };
    }

    // Demo / Sandbox Billing (local development & evaluation — zero real charges)
    const eventKey = idempotencyKey
      ? `demo:${user.id}:${idempotencyKey}`
      : `demo:${user.id}:${cleanTier}:${cleanCycle}:${crypto.randomUUID()}`;

    const sub = await this._upsertSubscriptionAndEvent({
      userId: user.id,
      planTier: cleanTier,
      billingCycle: cleanCycle,
      status: 'active',
      provider: 'demo',
      eventKey,
      eventType: cleanTier === 'free' ? 'plan_downgraded' : 'checkout_completed',
      amountCents,
      payload: { demo: true, note: 'Sandbox billing — no real card charged.' },
    });

    logger.info({ event: 'billing_demo_checkout', userId: user.id, planTier: cleanTier, billingCycle: cleanCycle, amountCents });

    return {
      mode: 'demo',
      isDemoBilling: true,
      message: cleanTier === 'free'
        ? 'Plan changed to Free.'
        : `Sandbox upgrade complete! ${getPlanConfig(cleanTier, this.plans).name} (${cleanCycle}) is now active. No real card was charged.`,
      subscription: {
        id: sub.id,
        planTier: sub.plan_tier,
        effectivePlan: resolveEffectivePlan({ ...user, planTier: sub.plan_tier, planStatus: sub.status }, this.plans),
        billingCycle: sub.billing_cycle,
        status: sub.status,
        provider: sub.provider,
        currentPeriodEnd: sub.current_period_end,
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      },
      amountCents,
    };
  }

  async verifyRazorpayCheckout({ user, orderId, paymentId = '', signature = '', simulateResult = 'success' }) {
    if (!user?.id || String(user.id).startsWith('service:')) {
      throw Object.assign(new Error('Sign in with a personal account to verify payment.'), { statusCode: 400 });
    }
    const cleanOrderId = String(orderId || '').trim();
    if (!cleanOrderId) {
      throw Object.assign(new Error('orderId is required.'), { statusCode: 400 });
    }

    const pendingRes = await this.dbQuery(
      `SELECT id, user_id, plan_tier, billing_cycle, amount_cents, provider, payload
       FROM billing_events
       WHERE event_key = $1 AND user_id = $2 AND event_type = 'order_created'
       LIMIT 1`,
      [`rzp_order:${cleanOrderId}`, user.id]
    );
    const pending = pendingRes.rows[0];
    if (!pending) {
      throw Object.assign(new Error('Pending Razorpay order not found for your account.'), { statusCode: 404 });
    }

    const isLiveRzp = pending.provider === 'razorpay';
    const finalPaymentId = String(paymentId || `pay_sbx_${crypto.randomBytes(6).toString('hex')}`);

    if (!isLiveRzp && simulateResult === 'failure') {
      await this.dbQuery(
        `INSERT INTO billing_events (event_key, user_id, event_type, plan_tier, billing_cycle, amount_cents, currency, provider, payload)
         VALUES ($1, $2, 'payment_failed', $3, $4, $5, 'USD', $6, $7::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `rzp_fail:${cleanOrderId}`,
          user.id,
          pending.plan_tier,
          pending.billing_cycle,
          pending.amount_cents,
          pending.provider,
          JSON.stringify({ orderId: cleanOrderId, paymentId: finalPaymentId, simulated: true }),
        ]
      );
      return {
        verified: false,
        status: 'failed',
        message: 'Simulated Razorpay Sandbox payment failed. Your current plan was NOT changed.',
      };
    }

    // Live Razorpay strictly requires HMAC-SHA256 signature verification.
    if (isLiveRzp || (this.razorpayKeySecret && signature)) {
      const ok = verifyRazorpayPaymentSignature({
        orderId: cleanOrderId,
        paymentId: finalPaymentId,
        signature,
        keySecret: this.razorpayKeySecret,
      });
      if (!ok) {
        throw Object.assign(new Error('Invalid Razorpay payment signature.'), { statusCode: 400 });
      }
    }

    const meta = pending.payload || {};
    if (!isLiveRzp) {
      // Touch Razorpay Sandbox capture endpoint for realistic end-to-end simulation (non-fatal)
      await this._razorpayRequest(`/v1/payments/${encodeURIComponent(finalPaymentId)}/capture`, {
        method: 'POST',
        body: { amount: Number(pending.amount_cents), currency: 'USD' },
      });
    }

    const sub = await this._upsertSubscriptionAndEvent({
      userId: user.id,
      planTier: pending.plan_tier,
      billingCycle: pending.billing_cycle,
      status: 'active',
      provider: pending.provider,
      providerCustomerId: meta.customerId || null,
      providerSubscriptionId: meta.subscriptionId || null,
      eventKey: `rzp_pay:${cleanOrderId}`,
      eventType: 'checkout_completed',
      amountCents: Number(pending.amount_cents || 0),
      payload: {
        orderId: cleanOrderId,
        paymentId: finalPaymentId,
        subscriptionId: meta.subscriptionId || null,
        sandbox: !isLiveRzp,
        note: isLiveRzp ? 'Razorpay live payment verified.' : 'Razorpay Sandbox (beeceptor mock) — no real money charged.',
      },
    });

    logger.info({
      event: 'razorpay_payment_verified',
      userId: user.id,
      provider: pending.provider,
      orderId: cleanOrderId,
      planTier: pending.plan_tier,
    });

    return {
      verified: true,
      status: 'captured',
      isDemoBilling: !isLiveRzp,
      paymentId: finalPaymentId,
      orderId: cleanOrderId,
      message: `${getPlanConfig(pending.plan_tier, this.plans).name} (${pending.billing_cycle}) activated via ${isLiveRzp ? 'Razorpay' : 'Razorpay Sandbox'}!${isLiveRzp ? '' : ' No real money was charged.'}`,
      subscription: {
        id: sub.id,
        planTier: sub.plan_tier,
        effectivePlan: resolveEffectivePlan({ ...user, planTier: sub.plan_tier, planStatus: sub.status }, this.plans),
        billingCycle: sub.billing_cycle,
        status: sub.status,
        provider: sub.provider,
        currentPeriodEnd: sub.current_period_end,
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      },
    };
  }

  async handleRazorpayWebhook({ rawBody, signatureHeader }) {
    if (!this.razorpayWebhookSecret) {
      throw Object.assign(new Error('Razorpay webhook secret is not configured.'), { statusCode: 503 });
    }
    if (!verifyRazorpayWebhookSignature(rawBody, signatureHeader, this.razorpayWebhookSecret)) {
      throw Object.assign(new Error('Invalid Razorpay webhook signature.'), { statusCode: 400 });
    }
    const evt = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));
    const type = String(evt?.event || '');
    const subEntity = evt?.payload?.subscription?.entity || null;
    const payEntity = evt?.payload?.payment?.entity || null;
    const eventKey = `rzp_wh:${type}:${subEntity?.id || payEntity?.id || crypto.randomUUID()}`;

    if ((type === 'subscription.activated' || type === 'subscription.charged') && subEntity?.id) {
      await this.dbQuery(
        `UPDATE subscriptions SET status = 'active', cancel_at_period_end = FALSE, updated_at = NOW()
         WHERE provider_subscription_id = $1`,
        [String(subEntity.id)]
      );
      await this.dbQuery(
        `INSERT INTO billing_events (event_key, event_type, plan_tier, billing_cycle, amount_cents, currency, provider, payload)
         VALUES ($1, 'webhook_received', 'pro', 'monthly', $2, 'USD', 'razorpay', $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [eventKey, Number(payEntity?.amount || 0), JSON.stringify({ type, subscriptionId: subEntity.id })]
      );
    } else if (type === 'subscription.cancelled' && subEntity?.id) {
      await this.dbQuery(
        `UPDATE subscriptions SET plan_tier = 'free', billing_cycle = 'none', status = 'canceled', cancel_at_period_end = FALSE, updated_at = NOW()
         WHERE provider_subscription_id = $1`,
        [String(subEntity.id)]
      );
    }
    return { received: true, event: type };
  }

  async cancelSubscription({ user }) {
    if (!user?.id || String(user.id).startsWith('service:')) {
      throw Object.assign(new Error('Invalid account for cancellation.'), { statusCode: 400 });
    }
    const res = await this.dbQuery(
      `UPDATE subscriptions
       SET cancel_at_period_end = TRUE, updated_at = NOW()
       WHERE user_id = $1 AND plan_tier <> 'free'
       RETURNING id, plan_tier, billing_cycle, status, provider, provider_subscription_id, current_period_end, cancel_at_period_end`,
      [user.id]
    );
    if (res.rowCount === 0) {
      return { canceled: false, message: 'No active paid subscription to cancel.' };
    }
    const sub = res.rows[0];
    if ((sub.provider === 'razorpay_sandbox' || sub.provider === 'razorpay') && sub.provider_subscription_id) {
      await this._razorpayRequest(`/v1/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}/cancel`, {
        method: 'POST',
        body: { cancel_at_cycle_end: 1 },
      });
    }
    await this.dbQuery(
      `INSERT INTO billing_events (event_key, user_id, subscription_id, event_type, plan_tier, billing_cycle, amount_cents, currency, provider, payload)
       VALUES ($1, $2, $3, 'canceled', $4, $5, 0, 'USD', $6, '{}'::jsonb)
       ON CONFLICT (event_key) DO NOTHING`,
      [`cancel:${user.id}:${Date.now()}`, user.id, sub.id, sub.plan_tier, sub.billing_cycle, sub.provider]
    );
    return {
      canceled: true,
      message: 'Subscription scheduled to cancel at end of current billing period.',
      subscription: {
        id: sub.id,
        planTier: sub.plan_tier,
        billingCycle: sub.billing_cycle,
        status: sub.status,
        currentPeriodEnd: sub.current_period_end,
        cancelAtPeriodEnd: true,
      },
    };
  }

  async listBillingHistory(userId, limit = 20) {
    const res = await this.dbQuery(
      `SELECT id, event_type AS "eventType", plan_tier AS "planTier", billing_cycle AS "billingCycle",
              amount_cents AS "amountCents", currency, provider, created_at AS "createdAt"
       FROM billing_events
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, Math.max(1, Math.min(100, Number(limit) || 20))]
    );
    return res.rows;
  }

  async handleStripeWebhook({ rawBody, signatureHeader }) {
    if (!this.stripeWebhookSecret) {
      throw Object.assign(new Error('Stripe webhook secret is not configured.'), { statusCode: 503 });
    }
    if (!verifyStripeWebhookSignature(rawBody, signatureHeader, this.stripeWebhookSecret)) {
      throw Object.assign(new Error('Invalid Stripe webhook signature.'), { statusCode: 400 });
    }
    const evt = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));
    const eventId = String(evt?.id || '');
    const type = String(evt?.type || '');
    const obj = evt?.data?.object || {};

    if (!eventId) {
      throw Object.assign(new Error('Missing Stripe event id.'), { statusCode: 400 });
    }

    if (type === 'checkout.session.completed') {
      const userId = obj.metadata?.userId || obj.client_reference_id;
      const planTier = normalizePlanTier(obj.metadata?.planTier || 'pro');
      const billingCycle = obj.metadata?.billingCycle === 'annual' ? 'annual' : 'monthly';
      if (userId) {
        await this._upsertSubscriptionAndEvent({
          userId,
          planTier,
          billingCycle,
          status: 'active',
          provider: 'stripe',
          providerCustomerId: obj.customer || null,
          providerSubscriptionId: obj.subscription || null,
          eventKey: `stripe:${eventId}`,
          eventType: 'checkout_completed',
          amountCents: Number(obj.amount_total || priceCentsFor(planTier, billingCycle, this.plans)),
          payload: { stripeEventType: type },
        });
      }
    } else if (type === 'customer.subscription.deleted' && obj.id) {
      await this.dbQuery(
        `UPDATE subscriptions
         SET plan_tier = 'free', billing_cycle = 'none', status = 'canceled', cancel_at_period_end = FALSE, updated_at = NOW()
         WHERE provider_subscription_id = $1`,
        [String(obj.id)]
      );
    }

    return { received: true, eventId, type };
  }

  // --- Admin Console Operations ---
  async getAdminOverview() {
    const [usersRes, subsRes, revenueRes, eventsRes] = await Promise.all([
      this.dbQuery(
        `SELECT COUNT(*)::int AS total_users,
                COUNT(*) FILTER (WHERE role = 'admin')::int AS admins,
                COUNT(*) FILTER (WHERE role = 'mentor')::int AS mentors
         FROM users`
      ),
      this.dbQuery(
        `SELECT COALESCE(s.plan_tier, 'free') AS plan_tier, COUNT(*)::int AS count
         FROM users u
         LEFT JOIN subscriptions s ON s.user_id = u.id
         GROUP BY COALESCE(s.plan_tier, 'free')`
      ),
      this.dbQuery(
        `SELECT COALESCE(SUM(amount_cents) FILTER (WHERE provider IN ('stripe', 'razorpay')), 0)::int AS live_revenue_cents,
                COALESCE(SUM(amount_cents) FILTER (WHERE provider IN ('demo', 'razorpay_sandbox')), 0)::int AS demo_revenue_cents
         FROM billing_events
         WHERE event_type = 'checkout_completed'`
      ),
      this.dbQuery(
        `SELECT be.id, be.event_type AS "eventType", be.plan_tier AS "planTier",
                be.billing_cycle AS "billingCycle", be.amount_cents AS "amountCents",
                be.provider, be.created_at AS "createdAt", u.email AS "userEmail"
         FROM billing_events be
         LEFT JOIN users u ON u.id = be.user_id
         ORDER BY be.created_at DESC
         LIMIT 25`
      ),
    ]);

    const tierCounts = { free: 0, pro: 0, elite: 0 };
    for (const row of subsRes.rows || []) {
      tierCounts[row.plan_tier] = Number(row.count || 0);
    }
    return {
      users: usersRes.rows[0] || { total_users: 0, admins: 0, mentors: 0 },
      planDistribution: tierCounts,
      revenue: {
        liveCents: Number(revenueRes.rows[0]?.live_revenue_cents || 0),
        demoCents: Number(revenueRes.rows[0]?.demo_revenue_cents || 0),
        currency: 'USD',
      },
      recentBillingEvents: eventsRes.rows || [],
      billingMode: this.billingMode,
    };
  }

  async listAdminUsers({ search = '', limit = 50 } = {}) {
    const q = String(search || '').trim();
    const res = q
      ? await this.dbQuery(
          `SELECT u.id, u.email, u.name, u.role, u.is_active AS "isActive",
                  u.xp_total AS "xpTotal", u.streak_days AS "streakDays",
                  u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
                  COALESCE(s.plan_tier, 'free') AS "planTier",
                  COALESCE(s.status, 'active') AS "planStatus",
                  COALESCE(s.billing_cycle, 'none') AS "billingCycle",
                  s.current_period_end AS "currentPeriodEnd",
                  COALESCE(s.provider, 'demo') AS provider
           FROM users u
           LEFT JOIN subscriptions s ON s.user_id = u.id
           WHERE LOWER(u.email) LIKE LOWER($1) OR LOWER(u.name) LIKE LOWER($1)
           ORDER BY u.created_at DESC
           LIMIT $2`,
          [`%${q}%`, Math.max(1, Math.min(200, Number(limit) || 50))]
        )
      : await this.dbQuery(
          `SELECT u.id, u.email, u.name, u.role, u.is_active AS "isActive",
                  u.xp_total AS "xpTotal", u.streak_days AS "streakDays",
                  u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
                  COALESCE(s.plan_tier, 'free') AS "planTier",
                  COALESCE(s.status, 'active') AS "planStatus",
                  COALESCE(s.billing_cycle, 'none') AS "billingCycle",
                  s.current_period_end AS "currentPeriodEnd",
                  COALESCE(s.provider, 'demo') AS provider
           FROM users u
           LEFT JOIN subscriptions s ON s.user_id = u.id
           ORDER BY u.created_at DESC
           LIMIT $1`,
          [Math.max(1, Math.min(200, Number(limit) || 50))]
        );
    return (res.rows || []).map((u) => {
      const effectivePlan = resolveEffectivePlan(u, this.plans);
      return { ...u, effectivePlan, rateLimitPerMinute: getPlanConfig(effectivePlan, this.plans).limits.rateLimitPerMinute };
    });
  }

  async adminUpdateUserRole({ targetUserId, role, actorId }) {
    if (!VALID_ROLES.includes(role)) {
      throw Object.assign(new Error(`Invalid role '${role}'. Allowed: ${VALID_ROLES.join(', ')}`), { statusCode: 400 });
    }
    if (String(targetUserId) === String(actorId) && role !== 'admin') {
      throw Object.assign(new Error('You cannot remove your own admin role.'), { statusCode: 400 });
    }
    const hideFromLeaderboard = role === 'admin' || role === 'mentor';
    const res = await this.dbQuery(
      `UPDATE users
       SET role = $2,
           show_on_leaderboard = CASE WHEN $3 THEN FALSE ELSE show_on_leaderboard END,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, email, name, role, show_on_leaderboard AS "showOnLeaderboard"`,
      [targetUserId, role, hideFromLeaderboard]
    );
    if (res.rowCount === 0) {
      throw Object.assign(new Error('User not found.'), { statusCode: 404 });
    }
    logger.info({ event: 'admin_role_updated', actorId, targetUserId, role });
    await Promise.resolve(this.onPlanChanged(targetUserId)).catch(() => {});
    await this.governance.appendAuditLog({
      actorId,
      action: 'admin_role_updated',
      targetType: 'user',
      targetId: targetUserId,
      afterState: { role, showOnLeaderboard: res.rows[0]?.showOnLeaderboard },
    });
    return res.rows[0];
  }

  async adminGrantPlan({ targetUserId, planTier, billingCycle = 'monthly', expiresInSeconds = null, actorId }) {
    const cleanTier = normalizePlanTier(planTier);
    const cleanCycle = cleanTier === 'free' ? 'none' : (billingCycle === 'annual' ? 'annual' : 'monthly');
    const periodEndOverride = cleanTier !== 'free' && expiresInSeconds
      ? new Date(Date.now() + Math.max(60, Math.min(365 * 86400, Number(expiresInSeconds))) * 1000)
      : null;
    const userCheck = await this.dbQuery('SELECT id, email FROM users WHERE id = $1 LIMIT 1', [targetUserId]);
    if (userCheck.rowCount === 0) {
      throw Object.assign(new Error('User not found.'), { statusCode: 404 });
    }
    const sub = await this._upsertSubscriptionAndEvent({
      userId: targetUserId,
      planTier: cleanTier,
      billingCycle: cleanCycle,
      status: 'active',
      provider: 'admin_grant',
      eventKey: `admin_grant:${actorId}:${targetUserId}:${cleanTier}:${Date.now()}`,
      eventType: 'admin_grant',
      amountCents: 0,
      payload: { grantedBy: actorId, expiresInSeconds: expiresInSeconds || null },
      periodEndOverride,
    });
    logger.info({ event: 'admin_plan_granted', actorId, targetUserId, planTier: cleanTier });
    if (!this.isMockDb) {
      await this.governance.enqueueOutboxEvent({
        eventKey: `plan_changed:admin:${actorId}:${targetUserId}:${cleanTier}:${Date.now()}`,
        eventType: 'plan_changed',
        aggregateId: targetUserId,
        payload: { userId: targetUserId, planTier: cleanTier, reason: 'admin_grant' },
      }).catch(() => {});
    }
    await this.governance.appendAuditLog({
      actorId,
      action: 'admin_plan_granted',
      targetType: 'subscription',
      targetId: targetUserId,
      afterState: { planTier: cleanTier, billingCycle: cleanCycle, expiresInSeconds: expiresInSeconds || null },
    });
    return sub;
  }

  /**
   * Daily Billing Reconciliation: compares local active paid subscriptions against
   * live Stripe/Razorpay provider APIs (never mutates local tiers automatically without operator review).
   */
  async reconcileSubscriptions() {
    const res = await this.dbQuery(
      `SELECT id, user_id, plan_tier, status, provider, provider_subscription_id, current_period_end
       FROM subscriptions
       WHERE plan_tier <> 'free'
       ORDER BY updated_at DESC
       LIMIT 200`
    );
    const rows = res.rows || [];
    const report = {
      checkedAt: new Date().toISOString(),
      totalPaid: rows.length,
      synced: 0,
      skipped: 0,
      drifted: [],
    };
    for (const row of rows) {
      if (row.provider === 'demo' || row.provider === 'admin_grant' || !row.provider_subscription_id) {
        report.skipped += 1;
        continue;
      }
      if (row.provider === 'stripe' && this.stripeSecretKey) {
        try {
          const r = await this.fetchImpl(
            `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(row.provider_subscription_id)}`,
            { headers: { Authorization: `Bearer ${this.stripeSecretKey}` } }
          );
          if (!r.ok) {
            report.drifted.push({ userId: row.user_id, provider: 'stripe', localStatus: row.status, remoteStatus: `http_${r.status}` });
            continue;
          }
          const remote = await r.json();
          if (remote.status !== row.status) {
            report.drifted.push({ userId: row.user_id, provider: 'stripe', localStatus: row.status, remoteStatus: remote.status });
          } else {
            report.synced += 1;
          }
        } catch (err) {
          report.drifted.push({ userId: row.user_id, provider: 'stripe', localStatus: row.status, remoteStatus: `error:${err.message}` });
        }
      } else if ((row.provider === 'razorpay' || row.provider === 'razorpay_sandbox') && this.razorpayKeyId) {
        try {
          const authHeader =
            this.razorpayKeySecret
              ? { Authorization: `Basic ${Buffer.from(`${this.razorpayKeyId}:${this.razorpayKeySecret}`).toString('base64')}` }
              : {};
          const r = await this.fetchImpl(
            `${this.razorpayApiBase}/v1/subscriptions/${encodeURIComponent(row.provider_subscription_id)}`,
            { headers: authHeader }
          );
          if (!r.ok) {
            report.drifted.push({ userId: row.user_id, provider: row.provider, localStatus: row.status, remoteStatus: `http_${r.status}` });
            continue;
          }
          const remote = await r.json();
          const remoteStatus = String(remote.status || 'unknown').toLowerCase();
          if (remoteStatus !== 'unknown' && remoteStatus !== row.status) {
            report.drifted.push({ userId: row.user_id, provider: row.provider, localStatus: row.status, remoteStatus });
          } else {
            report.synced += 1;
          }
        } catch (err) {
          report.drifted.push({ userId: row.user_id, provider: row.provider, localStatus: row.status, remoteStatus: `error:${err.message}` });
        }
      } else {
        report.skipped += 1;
      }
    }
    return report;
  }
}

export const billingService = new BillingService();
