import crypto from 'node:crypto';
import Redis from 'ioredis';
import config from '../config/index.js';
import { query as pgQuery } from '../db/pool.js';
import { formatPgVector } from '../db/vectorStore.js';
import { logger } from '../core/utils/logger.js';
import { BoundedMap } from '../core/utils/boundedMap.js';

// In-process cache (used when Redis is unavailable). Entries carry their own expiresAt; the size cap
// stops keys that are never read again from piling up.
const memoryCache = new BoundedMap({ maxEntries: 5000 });
export const memoryCacheForTests = memoryCache;
const semanticMemoryCache = [];
const MAX_SEMANTIC_MEMORY_ITEMS = 150;

export function cosineSimilarity(a = [], b = []) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += Number(a[i]) * Number(b[i]);
    normA += Number(a[i]) * Number(a[i]);
    normB += Number(b[i]) * Number(b[i]);
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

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
    return this.redis ? 'redis+semantic' : 'memory+semantic';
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

  /**
   * Semantic Cache lookup using cosine similarity over normalized query embeddings.
   * Strictly partitioned by scopeKey (userId + language + hintMode + retrievalMode) to prevent cross-tenant leaks.
   */
  async getSemantic({
    queryVector,
    scopeKey = 'shared',
    minSimilarity = config.semanticCacheSimilarityThreshold,
    dbQuery = pgQuery,
  } = {}) {
    if (!Array.isArray(queryVector) || queryVector.length === 0) return null;

    // 1. Check in-memory semantic cache first for sub-ms hits
    const now = Date.now();
    let bestMem = null;
    let bestMemScore = -1;
    for (let i = semanticMemoryCache.length - 1; i >= 0; i -= 1) {
      const entry = semanticMemoryCache[i];
      if (entry.expiresAt <= now) {
        semanticMemoryCache.splice(i, 1);
        continue;
      }
      if (entry.scopeKey !== scopeKey) continue;
      const sim = cosineSimilarity(queryVector, entry.embedding);
      if (sim >= minSimilarity && sim > bestMemScore) {
        bestMemScore = sim;
        bestMem = entry;
      }
    }
    if (bestMem) {
      bestMem.hitCount += 1;
      return {
        value: bestMem.value,
        similarity: Number(bestMemScore.toFixed(4)),
        source: 'memory-semantic',
        matchedQuery: bestMem.queryText,
      };
    }

    // 2. Query PostgreSQL pgvector semantic_cache table if available
    if (typeof dbQuery === 'function') {
      try {
        const vectorLiteral = formatPgVector(queryVector);
        const res = await dbQuery(
          `SELECT id, query_text AS "queryText", response_payload AS "responsePayload",
                  (1 - (embedding <=> $1::vector)) AS similarity
           FROM semantic_cache
           WHERE scope_key = $2 AND expires_at > NOW() AND (1 - (embedding <=> $1::vector)) >= $3
           ORDER BY embedding <=> $1::vector ASC
           LIMIT 1`,
          [vectorLiteral, scopeKey, minSimilarity]
        );
        if (res.rows?.length > 0) {
          const hit = res.rows[0];
          dbQuery(
            'UPDATE semantic_cache SET hit_count = hit_count + 1, updated_at = NOW() WHERE id = $1',
            [hit.id]
          ).catch(() => {});
          return {
            value: hit.responsePayload,
            similarity: Number(Number(hit.similarity || 0).toFixed(4)),
            source: 'pgvector-semantic',
            matchedQuery: hit.queryText,
          };
        }
      } catch {
        // Non-fatal fallback when DB is offline in local/test mode
      }
    }

    return null;
  }

  async setSemantic({
    queryText,
    queryVector,
    scopeKey = 'shared',
    value,
    ttlSeconds = config.semanticCacheTtlSeconds,
    dbQuery = pgQuery,
  } = {}) {
    if (!Array.isArray(queryVector) || queryVector.length === 0 || !value) return;

    const expiresAtMs = Date.now() + ttlSeconds * 1000;
    const cacheKey = crypto
      .createHash('sha256')
      .update(`${scopeKey}:${String(queryText || '').trim().toLowerCase()}`)
      .digest('hex');

    const existingIdx = semanticMemoryCache.findIndex((e) => e.cacheKey === cacheKey);
    const memEntry = {
      cacheKey,
      scopeKey,
      queryText,
      embedding: queryVector,
      value,
      hitCount: 0,
      expiresAt: expiresAtMs,
    };
    if (existingIdx >= 0) {
      semanticMemoryCache[existingIdx] = memEntry;
    } else {
      semanticMemoryCache.push(memEntry);
      if (semanticMemoryCache.length > MAX_SEMANTIC_MEMORY_ITEMS) {
        semanticMemoryCache.shift();
      }
    }

    if (typeof dbQuery === 'function') {
      try {
        await dbQuery(
          `INSERT INTO semantic_cache (cache_key, scope_key, query_text, embedding, response_payload, expires_at)
           VALUES ($1, $2, $3, $4::vector, $5::jsonb, $6::timestamptz)
           ON CONFLICT (cache_key) DO UPDATE SET
             response_payload = EXCLUDED.response_payload,
             embedding = EXCLUDED.embedding,
             expires_at = EXCLUDED.expires_at,
             updated_at = NOW()`,
          [
            cacheKey,
            scopeKey,
            String(queryText || '').slice(0, 1000),
            formatPgVector(queryVector),
            JSON.stringify(value),
            new Date(expiresAtMs).toISOString(),
          ]
        );
      } catch {
        // Non-fatal fallback when DB is offline in local/test mode
      }
    }
  }

  clearSemanticMemoryForTest() {
    semanticMemoryCache.length = 0;
    memoryCache.clear();
  }

  async close() {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
      this.redis = null;
    }
  }
}

export const cacheService = new CacheService();
