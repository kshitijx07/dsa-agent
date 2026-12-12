import Redis from 'ioredis';
import config from '../config/index.js';
import { logger } from '../core/utils/logger.js';

const memoryCache = new Map();

class CacheService {
  constructor() {
    this.redis = null;
    if (config.redisUrl) {
      try {
        this.redis = new Redis(config.redisUrl, {
          maxRetriesPerRequest: 2,
          lazyConnect: true,
          connectTimeout: 2000,
        });
        this.redis.on('error', (err) => {
          logger.warn({ event: 'redis_error_fallback_memory', error: err.message });
        });
      } catch (err) {
        logger.warn({ event: 'redis_init_failed', error: err.message });
        this.redis = null;
      }
    }
  }

  getMode() {
    return this.redis ? 'redis' : 'memory';
  }

  getRedisClient() {
    return this.redis;
  }

  async get(key) {
    if (this.redis) {
      try {
        const val = await this.redis.get(key);
        return val ? JSON.parse(val) : null;
      } catch {
        // fall through to memory
      }
    }
    const entry = memoryCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      memoryCache.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key, value, ttlSeconds = 300) {
    if (this.redis) {
      try {
        await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
        return;
      } catch {
        // fall through to memory
      }
    }
    memoryCache.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }
}

export const cacheService = new CacheService();
