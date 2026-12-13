import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { LearnerMemoryService } from '../../services/learnerMemoryService.js';
import { checkDatabaseHealth, closePool, query } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const db = await checkDatabaseHealth().catch(() => ({ healthy: false }));
const skip = db.healthy ? false : 'test database not available (see .env.test.example)';
const userId = `review-test-${Date.now()}`;

after(async () => {
  if (db.healthy) await query('DELETE FROM learner_topic_memory WHERE user_id = $1', [userId]);
  await closePool();
  await cacheService.close();
});

describe('Fix 4.4: the review schedule continues from the database after a restart', { skip }, () => {
  it('a new server process continues the SM-2 schedule instead of starting over', async () => {
    const before = new LearnerMemoryService();
    await before.submitSpacedReview({ userId, topic: 'graphs', quality: 5 }); // rep 1, 1 day
    const second = await before.submitSpacedReview({ userId, topic: 'graphs', quality: 5 }); // rep 2, 6 days
    assert.equal(second.repetitions, 2);
    assert.equal(second.intervalDays, 6);

    const afterRestart = new LearnerMemoryService(); // empty in-memory state, same database
    const third = await afterRestart.submitSpacedReview({ userId, topic: 'graphs', quality: 5 });
    assert.equal(third.repetitions, 3, 'schedule must continue, not reset to 1');
    assert.ok(third.intervalDays > 6, `interval should grow beyond 6 days, got ${third.intervalDays}`);

    const { rows } = await query(
      'SELECT repetitions, interval_days, attempts FROM learner_topic_memory WHERE user_id = $1 AND topic = $2',
      [userId, 'graphs']
    );
    assert.equal(rows[0].repetitions, 3);
    assert.equal(rows[0].interval_days, third.intervalDays);
    assert.equal(rows[0].attempts, 3);
  });

  it('recurring bug counts survive a restart too', async () => {
    await new LearnerMemoryService().recordInteraction({ userId, topics: ['dp'], solved: false, bugClasses: ['off_by_one'] });
    const rows = await new LearnerMemoryService().recordInteraction({
      userId,
      topics: ['dp'],
      solved: false,
      bugClasses: ['off_by_one'],
    });
    assert.equal(rows[0].bugCounts.off_by_one, 2);
  });

  it('two reviews at the same moment are both counted', async () => {
    const a = new LearnerMemoryService();
    const b = new LearnerMemoryService();
    await Promise.all([
      a.submitSpacedReview({ userId, topic: 'heaps', quality: 4 }),
      b.submitSpacedReview({ userId, topic: 'heaps', quality: 4 }),
    ]);
    const { rows } = await query('SELECT attempts, repetitions FROM learner_topic_memory WHERE user_id = $1 AND topic = $2', [
      userId,
      'heaps',
    ]);
    assert.equal(rows[0].attempts, 2);
    assert.equal(rows[0].repetitions, 2);
  });
});

describe('Fix 4.4: a review that could not be saved is reported, not silently lost', () => {
  it('database down -> submitSpacedReview fails with 503', async () => {
    const svc = new LearnerMemoryService(async () => {
      throw new Error('connect ECONNREFUSED');
    });
    await assert.rejects(svc.submitSpacedReview({ userId: 'u-offline', topic: 'trees', quality: 4 }), (err) => err.statusCode === 503);
  });
});

describe('Fix 4.4b: the review interval is capped', () => {
  it('many perfect reviews never push the next review past a year (or out of date range)', async () => {
    const { computeNextSpacedReview, MAX_REVIEW_INTERVAL_DAYS } = await import('../../services/learnerMemoryService.js');
    let state = { easeFactor: 2.5, intervalDays: 1, repetitions: 0 };
    for (let i = 0; i < 60; i++) state = computeNextSpacedReview({ ...state, quality: 5 });
    assert.equal(MAX_REVIEW_INTERVAL_DAYS, 365);
    assert.equal(state.intervalDays, 365);
    const next = new Date(state.nextReviewAt);
    assert.ok(next.getFullYear() <= new Date().getFullYear() + 1, `next review in ${next.getFullYear()}`);
  });
});
