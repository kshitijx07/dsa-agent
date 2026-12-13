import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BoundedMap } from '../../core/utils/boundedMap.js';
import { HybridRedisRateLimitStore } from '../../backend/middleware/rateLimiter.js';
import { LearnerMemoryService } from '../../services/learnerMemoryService.js';

describe('Fix 4.8: BoundedMap never grows past its limit', () => {
  it('drops the least recently used entry when full', () => {
    const m = new BoundedMap({ maxEntries: 3 });
    m.set('a', 1).set('b', 2).set('c', 3);
    m.get('a'); // a is now most recently used
    m.set('d', 4);
    assert.equal(m.size, 3);
    assert.equal(m.has('b'), false, 'least recently used entry is evicted');
    assert.deepEqual([...m.keys()].sort(), ['a', 'c', 'd']);
  });

  it('expired entries disappear and are pruned while adding', () => {
    let now = 1000;
    const m = new BoundedMap({ maxEntries: 100, ttlMs: 50, now: () => now });
    m.set('old', 1);
    now += 60;
    assert.equal(m.get('old'), undefined);
    assert.equal(m.has('old'), false);
    m.set('x', 1);
    now += 60;
    for (let i = 0; i < 10; i++) m.set(`k${i}`, i);
    assert.equal(m.has('x'), false, 'expired entry removed without being read');
  });

  it('a million writes stay within the limit', () => {
    const m = new BoundedMap({ maxEntries: 1000 });
    for (let i = 0; i < 1_000_000; i++) m.set(`k${i}`, i);
    assert.equal(m.size, 1000);
  });
});

describe('Fix 4.8: the long-lived in-memory stores are bounded', () => {
  it('rate limiter memory store does not keep one entry per IP forever', async () => {
    const store = new HybridRedisRateLimitStore(60_000);
    assert.ok(store.memoryHits instanceof BoundedMap, 'rate limiter uses a bounded store');
    assert.ok(store.memoryHits.maxEntries <= 100_000);
  });

  it('learner memory per process is bounded', () => {
    const svc = new LearnerMemoryService(async () => ({ rows: [] }));
    assert.ok(svc.memoryByUser instanceof BoundedMap);
  });

  it('cacheService, checkpointer and private-notes fallbacks use bounded stores', async () => {
    const cache = await import('../../services/cacheService.js');
    const ckpt = await import('../../core/pgCheckpointer.js');
    const { DsaApplicationService } = await import('../../services/dsaService.js');
    assert.ok(cache.memoryCacheForTests instanceof BoundedMap);
    assert.ok(ckpt.memoryFallbackStoreForTests instanceof BoundedMap);
    const svc = new DsaApplicationService({});
    assert.ok(svc.privateNotesByUser instanceof BoundedMap);
    await cache.cacheService.close();
    const { closePool } = await import('../../db/pool.js');
    await closePool();
  });
});
