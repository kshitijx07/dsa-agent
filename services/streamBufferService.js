import crypto from 'node:crypto';
import { cacheService } from './cacheService.js';
import { BoundedMap } from '../core/utils/boundedMap.js';

const LOCAL_STREAMS = new BoundedMap({ maxEntries: 200, ttlMs: 5 * 60 * 1000 });
const STREAM_TTL_SECONDS = 300;
const STREAM_MAX_LEN = 500;

/**
 * Resumable SSE Stream Buffer backed by Redis Streams (XADD / XRANGE) with memory fallback.
 * If a mobile/browser connection drops mid-generation, the client can reconnect to
 * GET /api/v1/streams/:runId?lastEventId=... without re-burning Gemini tokens.
 */
export class StreamBufferService {
  constructor(deps = {}) {
    this.cache = deps.cacheService || cacheService;
  }

  createRunId(prefix = 'run') {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  async append({ runId, ownerUserId = 'anonymous', event = 'token', data = {} }) {
    const payload = JSON.stringify({ event, data, ts: Date.now() });
    const redis = this.cache?.getRedisClient?.();
    if (redis) {
      try {
        const key = `dsa:stream:${runId}`;
        const metaKey = `dsa:stream:meta:${runId}`;
        await redis.set(metaKey, String(ownerUserId), 'EX', STREAM_TTL_SECONDS, 'NX');
        const id = await redis.xadd(key, 'MAXLEN', '~', STREAM_MAX_LEN, '*', 'payload', payload);
        await redis.expire(key, STREAM_TTL_SECONDS);
        return id;
      } catch {
        // fallback to memory
      }
    }
    let entry = LOCAL_STREAMS.get(runId);
    if (!entry) {
      entry = { ownerUserId: String(ownerUserId), events: [] };
      LOCAL_STREAMS.set(runId, entry);
    }
    const seqId = `${Date.now()}-${entry.events.length + 1}`;
    entry.events.push({ id: seqId, event, data });
    if (entry.events.length > STREAM_MAX_LEN) entry.events.shift();
    return seqId;
  }

  async readSince({ runId, ownerUserId = 'anonymous', role = 'user', lastEventId = '0-0' }) {
    const redis = this.cache?.getRedisClient?.();
    if (redis) {
      try {
        const owner = await redis.get(`dsa:stream:meta:${runId}`);
        if (!owner) return { found: false, events: [] };
        if (role !== 'admin' && owner !== String(ownerUserId)) {
          throw Object.assign(new Error('Forbidden: stream belongs to another user.'), { statusCode: 403 });
        }
        const start = lastEventId && lastEventId !== '0-0' ? `(${lastEventId}` : '-';
        const raw = await redis.xrange(`dsa:stream:${runId}`, start, '+');
        const events = (raw || []).map(([id, fields]) => {
          const payloadStr = fields?.[1] || '{}';
          const parsed = JSON.parse(payloadStr);
          return { id, event: parsed.event, data: parsed.data };
        });
        return { found: true, events };
      } catch (err) {
        if (err.statusCode === 403) throw err;
        // fallback to memory
      }
    }

    const entry = LOCAL_STREAMS.get(runId);
    if (!entry) return { found: false, events: [] };
    if (role !== 'admin' && entry.ownerUserId !== String(ownerUserId)) {
      throw Object.assign(new Error('Forbidden: stream belongs to another user.'), { statusCode: 403 });
    }
    if (!lastEventId || lastEventId === '0-0') {
      return { found: true, events: [...entry.events] };
    }
    const idx = entry.events.findIndex((e) => e.id === lastEventId);
    return { found: true, events: idx >= 0 ? entry.events.slice(idx + 1) : [...entry.events] };
  }
}

export const streamBufferService = new StreamBufferService();
