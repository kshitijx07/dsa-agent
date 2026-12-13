import rateLimit from 'express-rate-limit';
import { BoundedMap } from '../../core/utils/boundedMap.js';
import config from '../../config/index.js';
import { cacheService } from '../../services/cacheService.js';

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

export function createApiRateLimiter() {
  return rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    store: new HybridRedisRateLimitStore(config.rateLimitWindowMs),
    keyGenerator: (req) => req.tenantId || req.ip || 'anonymous',
    handler: (req, res) => {
      res.status(429).json({
        error: 'Rate limit exceeded. Please slow down and retry shortly.',
        traceId: req.traceId,
      });
    },
  });
}
