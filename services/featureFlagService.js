import { query as pgQuery } from '../db/pool.js';
import { cacheService } from './cacheService.js';
import { metricsService } from './metricsService.js';
import { logger } from '../core/utils/logger.js';

const DEFAULT_FLAGS = Object.freeze({
  vision_enabled: true,
  sandbox_enabled: true,
  advisor_enabled: true,
  semantic_cache_enabled: true,
  new_signups_enabled: true,
  maintenance_mode: false,
});

const CACHE_TTL_MS = 15_000;

export class FeatureFlagService {
  constructor(deps = {}) {
    this.dbQuery = deps.dbQuery || pgQuery;
    this.cache = deps.cacheService || cacheService;
    this.flags = new Map(Object.entries(DEFAULT_FLAGS).map(([k, v]) => [k, { flagKey: k, enabled: v, description: '' }]));
    this.loadedAt = 0;

    if (typeof this.cache?.subscribeInvalidation === 'function') {
      this.cache.subscribeInvalidation((msg) => {
        if (msg?.type === 'feature_flag_updated' && msg.payload?.flagKey) {
          this.loadedAt = 0;
          if (typeof msg.payload.enabled === 'boolean') {
            const cur = this.flags.get(msg.payload.flagKey) || { flagKey: msg.payload.flagKey, description: '' };
            this.flags.set(msg.payload.flagKey, { ...cur, enabled: msg.payload.enabled });
          }
        }
      });
    }
  }

  async refreshIfStale(force = false) {
    if (!force && this.loadedAt && Date.now() - this.loadedAt < CACHE_TTL_MS) return;
    try {
      const res = await this.dbQuery(
        `SELECT flag_key AS "flagKey", enabled, description, updated_by AS "updatedBy", updated_at AS "updatedAt"
         FROM system_feature_flags
         ORDER BY flag_key ASC`
      );
      if (Array.isArray(res.rows)) {
        for (const row of res.rows) {
          this.flags.set(row.flagKey, row);
        }
        this.loadedAt = Date.now();
      }
    } catch {
      // Fail safely to cached/default flags with a short retry backoff if DB is temporarily unreachable
      this.loadedAt = Date.now() - Math.max(0, CACHE_TTL_MS - 5_000);
    }
  }

  async isEnabled(flagKey) {
    await this.refreshIfStale();
    if (this.flags.has(flagKey)) return Boolean(this.flags.get(flagKey).enabled);
    return Boolean(DEFAULT_FLAGS[flagKey] ?? true);
  }

  async listFlags() {
    await this.refreshIfStale(true);
    return [...this.flags.values()].sort((a, b) => a.flagKey.localeCompare(b.flagKey));
  }

  async setFlag({ flagKey, enabled, description = null, actorId = 'admin' }) {
    const cleanKey = String(flagKey || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!cleanKey) {
      throw Object.assign(new Error('Valid flagKey is required.'), { statusCode: 400 });
    }
    const boolVal = Boolean(enabled);
    const res = await this.dbQuery(
      `INSERT INTO system_feature_flags (flag_key, enabled, description, updated_by, updated_at)
       VALUES ($1, $2, COALESCE($3, ''), $4, NOW())
       ON CONFLICT (flag_key) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         description = COALESCE($3, system_feature_flags.description),
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING flag_key AS "flagKey", enabled, description, updated_by AS "updatedBy", updated_at AS "updatedAt"`,
      [cleanKey, boolVal, description, String(actorId)]
    );
    const row = res.rows[0];
    this.flags.set(cleanKey, row);
    this.loadedAt = Date.now();
    await this.cache?.publishInvalidation?.('feature_flag_updated', { flagKey: cleanKey, enabled: boolVal });
    logger.warn({ event: 'feature_flag_toggled', flagKey: cleanKey, enabled: boolVal, actorId });
    return row;
  }

  middleware(flagKey, { allowAdminBypass = true, message = '' } = {}) {
    return async (req, res, next) => {
      if (allowAdminBypass && req.user?.role === 'admin') return next();
      const on = await this.isEnabled(flagKey);
      if (!on) {
        metricsService.inc('featureFlagBlocks');
        res.setHeader('X-Feature-Flag', `${flagKey}=off`);
        return res.status(503).json({
          error: message || `This capability (${flagKey}) is temporarily paused by operations.`,
          code: 'FEATURE_DISABLED',
          flagKey,
          traceId: req.traceId,
        });
      }
      return next();
    };
  }
}

export const featureFlagService = new FeatureFlagService();
