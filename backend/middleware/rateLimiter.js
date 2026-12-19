import rateLimit from 'express-rate-limit';
import { BoundedMap } from '../../core/utils/boundedMap.js';
import config from '../../config/index.js';
import { cacheService } from '../../services/cacheService.js';
import { getPlanConfig, resolveEffectivePlan } from '../../config/plans.js';

/**
 * Shared registry of active API rate-limit stores so upgrading/downgrading/expiring
 * a user's subscription clears their old Redis/memory counter immediately.
 */
const activeStores = new Set();

// Subscribe once to cross-replica rate-limit resets published via Redis Pub/Sub.
cacheService.subscribeInvalidation((msg) => {
  if (msg?.type === 'rate_limit_reset' && msg.payload?.userId) {
    const key = `user:${msg.payload.userId}`;
    for (const store of activeStores) {
      store.memoryHits?.delete(key);
    }
  }
});

export async function resetRateLimitForUser(userId) {
  if (!userId) return;
  const key = `user:${userId}`;
  await Promise.all([...activeStores].map((store) => store.resetKey(key)));
  const redis = cacheService.getRedisClient();
  if (redis) {
    try { await redis.del(`rl:dsa:${key}`); } catch { /* non-fatal */ }
  }
  await cacheService.publishInvalidation('rate_limit_reset', { userId });
}

export function rateLimitMaxForUser(user) {
  const effectivePlan = resolveEffectivePlan(user);
  return getPlanConfig(effectivePlan).limits.rateLimitPerMinute || config.rateLimitMaxRequests;
}

/**
 * Redis-backed express-rate-limit store with graceful fallback to in-memory counters
 * when Redis is unconfigured or temporarily unreachable.
 */
export class HybridRedisRateLimitStore {
  constructor(windowMs) {
    this.windowMs = windowMs;
    // One entry per client key; entries expire with their window so idle IPs do not accumulate.
    this.memoryHits = new BoundedMap({ maxEntries: 50000, ttlMs: windowMs });
    this.prefix = 'rl:dsa:';
  }

  _incrementMemory(key) {
    const now = Date.now();
    const existing = this.memoryHits.get(key);
    if (!existing || existing.resetAt <= now) {
      const resetAt = now + this.windowMs;
      const entry = { totalHits: 1, resetAt };
      this.memoryHits.set(key, entry);
      return { totalHits: 1, resetTime: new Date(resetAt) };
    }
    existing.totalHits += 1;
    return { totalHits: existing.totalHits, resetTime: new Date(existing.resetAt) };
  }

  async increment(key) {
    const redis = cacheService.getRedisClient();
    if (!redis) {
      return this._incrementMemory(key);
    }

    const redisKey = `${this.prefix}${key}`;
    try {
      const results = await redis.multi().incr(redisKey).pttl(redisKey).exec();
      const totalHits = Number(results?.[0]?.[1] || 1);
      let ttlMs = Number(results?.[1]?.[1] || -1);
      if (ttlMs < 0) {
        await redis.pexpire(redisKey, this.windowMs);
        ttlMs = this.windowMs;
      }
      return {
        totalHits,
        resetTime: new Date(Date.now() + ttlMs),
      };
    } catch {
      return this._incrementMemory(key);
    }
  }

  async decrement(key) {
    const redis = cacheService.getRedisClient();
    if (redis) {
      try {
        await redis.decr(`${this.prefix}${key}`);
        return;
      } catch {
        // Fall back to memory
      }
    }
    const existing = this.memoryHits.get(key);
    if (existing && existing.totalHits > 0) {
      existing.totalHits -= 1;
    }
  }

  async resetKey(key) {
    const redis = cacheService.getRedisClient();
    if (redis) {
      try {
        await redis.del(`${this.prefix}${key}`);
      } catch {
        // ignore
      }
    }
    this.memoryHits.delete(key);
  }
}

export function createApiRateLimiter(options = {}) {
  const windowMs = options.windowMs || config.rateLimitWindowMs;
  const store = new HybridRedisRateLimitStore(windowMs);
  if (!options.keyPrefix) activeStores.add(store);
  return rateLimit({
    windowMs,
    max: options.max
      ? options.max
      : (req) => rateLimitMaxForUser(req.user),
    standardHeaders: true,
    legacyHeaders: false,
    store,
    keyGenerator: (req) => options.keyPrefix ? `${options.keyPrefix}:${req.ip || 'anon'}` : (req.tenantId || req.ip || 'anonymous'),
    handler: (req, res) => {
      const effectivePlan = resolveEffectivePlan(req.user);
      const limit = options.max || rateLimitMaxForUser(req.user);
      res.setHeader('X-RateLimit-Plan', effectivePlan);
      res.status(429).json({
        error: `Rate limit exceeded (${limit}/min on ${effectivePlan.toUpperCase()} plan). Please slow down and retry shortly.`,
        code: 'RATE_LIMIT_EXCEEDED',
        planTier: effectivePlan,
        limit,
        upgradeUrl: effectivePlan === 'elite' ? null : '/plans',
        traceId: req.traceId,
      });
    },
  });
}
