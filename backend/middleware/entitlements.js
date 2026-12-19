import { query as pgQuery } from '../../db/pool.js';
import {
  buildPlans,
  getPlanConfig,
  resolveEffectivePlan,
  userHasEntitlement,
  requiredPlanForEntitlement,
  nextPlanFor,
  METRIC_LABELS,
  usagePeriodKey,
  usageResetAtIso,
} from '../../config/plans.js';
import { config } from '../../config/index.js';
import { metricsService } from '../../services/metricsService.js';

export const ACTIVE_PLANS = buildPlans(config);

/**
 * Refunds a consumed quota unit when an upstream dependency fails (5xx / LLM outage / timeout)
 * so Free / Pro / Elite users are never penalized for server-side failures.
 */
export async function refundQuota({
  user,
  metric,
  amount = 1,
  dbQuery = pgQuery,
  now = new Date(),
} = {}) {
  if (!user?.id || user.role === 'admin' || String(user.id).startsWith('service:')) return false;
  const periodKey = usagePeriodKey(metric, now);
  try {
    const res = await dbQuery(
      `UPDATE usage_daily
       SET used = GREATEST(0, used - $4), updated_at = NOW()
       WHERE user_id = $1 AND usage_date = $2::date AND metric = $3
       RETURNING used`,
      [user.id, periodKey, metric, Math.max(1, Number(amount) || 1)]
    );
    if (res.rowCount > 0) {
      metricsService.inc('quotaRefunds');
      return true;
    }
  } catch {
    // Non-fatal
  }
  return false;
}

/**
 * Resolve the effective plan config object for an Express req.user (or anonymous caller).
 */
export function planForUser(user, cfgPlans = ACTIVE_PLANS) {
  const tier = resolveEffectivePlan(user, cfgPlans);
  return getPlanConfig(tier, cfgPlans);
}

/**
 * Atomic quota increment backed by PostgreSQL usage_daily.
 * Uses a single conditional UPSERT so parallel requests cannot race past the daily/weekly limit.
 * Admin users bypass daily quotas completely.
 */
export async function consumeQuota({
  user,
  metric,
  amount = 1,
  dbQuery = pgQuery,
  cfgPlans = ACTIVE_PLANS,
  now = new Date(),
} = {}) {
  const plan = planForUser(user, cfgPlans);
  const limit = Number(plan.limits?.[metric] ?? 0);
  const resetAt = usageResetAtIso(metric, now);
  const periodKey = usagePeriodKey(metric, now);

  if (!user || !user.id || String(user.id).startsWith('service:')) {
    // Service accounts bypass; anonymous gets strict base limit without DB persistence.
    if (user?.role === 'admin') {
      return { allowed: true, metric, used: 0, limit: null, bypassed: true, resetAt, planTier: plan.id };
    }
    return { allowed: true, metric, used: 0, limit, bypassed: false, resetAt, planTier: plan.id };
  }

  if (user.role === 'admin') {
    return { allowed: true, metric, used: 0, limit: null, bypassed: true, resetAt, planTier: plan.id };
  }

  if (limit <= 0) {
    return {
      allowed: false,
      metric,
      used: 0,
      limit: 0,
      resetAt,
      planTier: plan.id,
      nextPlan: nextPlanFor(plan.id) || 'pro',
      label: METRIC_LABELS[metric] || metric,
    };
  }

  const res = await dbQuery(
    `INSERT INTO usage_daily (user_id, usage_date, metric, used, updated_at)
     VALUES ($1, $2::date, $3, $4, NOW())
     ON CONFLICT (user_id, usage_date, metric) DO UPDATE
       SET used = usage_daily.used + EXCLUDED.used,
           updated_at = NOW()
       WHERE usage_daily.used + EXCLUDED.used <= $5
     RETURNING used`,
    [user.id, periodKey, metric, amount, limit]
  );

  if (res.rowCount > 0) {
    return {
      allowed: true,
      metric,
      used: Number(res.rows[0].used),
      limit,
      remaining: Math.max(0, limit - Number(res.rows[0].used)),
      resetAt,
      planTier: plan.id,
    };
  }

  // Query current usage for accurate 429 response
  const currentRes = await dbQuery(
    `SELECT used FROM usage_daily WHERE user_id = $1 AND usage_date = $2::date AND metric = $3`,
    [user.id, periodKey, metric]
  );
  const used = Number(currentRes.rows[0]?.used ?? limit);
  return {
    allowed: false,
    metric,
    used,
    limit,
    remaining: 0,
    resetAt,
    planTier: plan.id,
    nextPlan: nextPlanFor(plan.id) || 'elite',
    label: METRIC_LABELS[metric] || metric,
  };
}

/**
 * Reads all current quota counters for a user (used on Dashboard & Pricing pages).
 */
export async function readUsageSummary({ user, dbQuery = pgQuery, cfgPlans = ACTIVE_PLANS, now = new Date() } = {}) {
  const plan = planForUser(user, cfgPlans);
  const isAdmin = user?.role === 'admin';
  const metrics = ['chat_messages', 'vision_images', 'coach_runs', 'brief_runs', 'sandbox_runs', 'advisor_runs', 'github_syncs'];
  const dailyKey = usagePeriodKey('chat_messages', now);
  const weeklyKey = usagePeriodKey('github_syncs', now);

  let rows = [];
  if (user?.id && !String(user.id).startsWith('service:')) {
    const res = await dbQuery(
      `SELECT metric, usage_date::text AS usage_date, used
       FROM usage_daily
       WHERE user_id = $1 AND usage_date IN ($2::date, $3::date)`,
      [user.id, dailyKey, weeklyKey]
    );
    rows = res.rows || [];
  }

  const byMetric = {};
  for (const m of metrics) {
    const key = m === 'github_syncs' ? weeklyKey : dailyKey;
    const hit = rows.find((r) => r.metric === m && String(r.usage_date).slice(0, 10) === key);
    const used = Number(hit?.used || 0);
    const limit = isAdmin ? null : Number(plan.limits[m] ?? 0);
    byMetric[m] = {
      metric: m,
      label: METRIC_LABELS[m] || m,
      used,
      limit,
      remaining: limit === null ? null : Math.max(0, limit - used),
      period: m === 'github_syncs' ? 'week' : 'day',
      resetAt: usageResetAtIso(m, now),
    };
  }

  return {
    planTier: plan.id,
    planName: plan.name,
    modelLabel: plan.model.label,
    isAdmin,
    limits: { ...plan.limits },
    entitlements: { ...plan.entitlements },
    metrics: byMetric,
  };
}

/**
 * Express middleware enforcing a boolean feature entitlement from config/plans.js.
 */
export function requireEntitlement(entitlementKey, cfgPlans = ACTIVE_PLANS) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.', traceId: req.traceId });
    }
    if (userHasEntitlement(req.user, entitlementKey, cfgPlans)) {
      return next();
    }
    const currentPlan = resolveEffectivePlan(req.user, cfgPlans);
    const requiredPlan = requiredPlanForEntitlement(entitlementKey, cfgPlans);
    return res.status(403).json({
      error: `This feature requires the ${requiredPlan.toUpperCase()} plan or higher.`,
      code: 'UPGRADE_REQUIRED',
      entitlement: entitlementKey,
      currentPlan,
      requiredPlan,
      upgradeUrl: '/plans',
      traceId: req.traceId,
    });
  };
}

/**
 * Express middleware enforcing a daily/weekly numeric quota.
 * Optionally accepts a custom skip predicate (e.g. only consume vision_images when an image is attached).
 */
export function enforceQuota(metric, { amount = 1, shouldConsume = null, dbQuery = pgQuery, cfgPlans = ACTIVE_PLANS } = {}) {
  return async (req, res, next) => {
    if (!req.user) return next();
    if (typeof shouldConsume === 'function' && !shouldConsume(req)) return next();
    try {
      const check = await consumeQuota({ user: req.user, metric, amount, dbQuery, cfgPlans });
      req.quota = req.quota || {};
      req.quota[metric] = check;
      if (!check.allowed) {
        return res.status(429).json({
          error: `${check.label} limit reached (${check.used}/${check.limit}) on your ${check.planTier.toUpperCase()} plan.`,
          code: 'QUOTA_EXCEEDED',
          metric,
          used: check.used,
          limit: check.limit,
          resetAt: check.resetAt,
          currentPlan: check.planTier,
          requiredPlan: check.nextPlan,
          upgradeUrl: '/plans',
          traceId: req.traceId,
        });
      }
      return next();
    } catch (err) {
      // Never silently fail open on unexpected quota DB errors
      return next(err);
    }
  };
}

/**
 * Checks tier-specific chat message character limit and image attachment byte limit.
 */
export function enforceChatInputLimits(cfgPlans = ACTIVE_PLANS) {
  return (req, res, next) => {
    if (!req.user || req.user.role === 'admin') return next();
    const plan = planForUser(req.user, cfgPlans);
    const question = String(req.body?.question || '');
    const maxChars = plan.limits.maxMessageChars;
    if (question.length > maxChars) {
      return res.status(413).json({
        error: `Message length (${question.length} chars) exceeds your ${plan.name} plan limit of ${maxChars} chars.`,
        code: 'MESSAGE_TOO_LARGE',
        used: question.length,
        limit: maxChars,
        currentPlan: plan.id,
        requiredPlan: nextPlanFor(plan.id) || 'elite',
        upgradeUrl: '/plans',
        traceId: req.traceId,
      });
    }
    const imgB64 = req.body?.imageAttachment?.dataBase64;
    if (imgB64) {
      const estimatedBytes = Math.floor((String(imgB64).length * 3) / 4);
      const maxBytes = plan.limits.maxImageBytes;
      if (estimatedBytes > maxBytes) {
        const mb = (maxBytes / (1024 * 1024)).toFixed(0);
        return res.status(413).json({
          error: `Image attachment exceeds your ${plan.name} plan limit of ${mb} MB.`,
          code: 'IMAGE_TOO_LARGE',
          used: estimatedBytes,
          limit: maxBytes,
          currentPlan: plan.id,
          requiredPlan: nextPlanFor(plan.id) || 'elite',
          upgradeUrl: '/plans',
          traceId: req.traceId,
        });
      }
    }
    return next();
  };
}
