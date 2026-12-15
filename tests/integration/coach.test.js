// The Coach against the real test database: a learner's own past solution shows up for them only,
// and the run is written to their learning memory.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { DsaApplicationService } from '../../services/dsaService.js';
import { checkDatabaseHealth, closePool, query } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const db = await checkDatabaseHealth().catch(() => ({ healthy: false }));
const skip = db.healthy ? false : 'test database not available (see .env.test.example)';
const tag = Date.now();
const alice = `coach-a-${tag}`;
const bob = `coach-b-${tag}`;

after(async () => {
  if (db.healthy) {
    await query('DELETE FROM sources WHERE source_key = ANY($1::text[])', [[`user-submissions-${alice}`, `user-submissions-${bob}`, `user-attempts-${alice}`, `user-attempts-${bob}`]]).catch(() => {});
    await query('DELETE FROM learner_topic_memory WHERE user_id = ANY($1::text[])', [[alice, bob]]).catch(() => {});
    await query(`DELETE FROM audit_logs WHERE user_id = ANY($1::text[])`, [[alice, bob]]).catch(() => {});
  }
  await closePool();
  await cacheService.close();
});

const BUGGY = 'def solve(nums, target):\n    lo, hi = 0, len(nums)\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if nums[mid] == target:\n            return mid\n    return -1';

describe('Coach end to end (real retrieval and learner memory)', { skip }, () => {
  it('uses only the caller\'s own past solutions, and remembers the attempt', async () => {
    const llm = { async generateStructured({ schema, fallbackValue }) { if (fallbackValue === null || fallbackValue === undefined) throw new Error('no model in tests'); return { data: schema.parse(fallbackValue), tokens: 0, model: 'fallback' }; } };
    const service = new DsaApplicationService({ llmHarness: llm });
    await service.saveSubmissionMemory({
      userId: alice, problemKey: 'search-insert-position', title: 'Search Insert Position', language: 'python',
      code: 'def solve(nums, target):\n    lo, hi = 0, len(nums) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if nums[mid] < target: lo = mid + 1\n        else: hi = mid - 1\n    return lo',
      topics: ['arrays', 'binary-search'], takeaway: 'closed range binary search on a sorted array',
    });

    const steps = [];
    const a = await service.coachAttempt({ userId: alice, problemKey: 'binary-search', code: BUGGY, language: 'python', traceId: `coach-${tag}-a`, onEvent: (e) => steps.push(e.step) });
    assert.equal(a.problemKey, 'binary-search');
    assert.equal(a.attemptSaved, true, 'the attempt is kept in Alice\'s private mistake memory');
    assert.equal(a.report.verdict.verified, false, 'the test environment has the sandbox off, and the report says so');
    assert.match(a.report.verdict.label, /^Not run/);
    assert.ok(a.report.similarPastSolution, 'Alice sees her own past solution');
    assert.match(a.report.similarPastSolution.title, /Search Insert Position/);
    assert.ok(a.report.sources.some((s) => s.origin === 'my_past_solution'));
    assert.deepEqual(a.trail.map((t) => t.tool).slice(0, 7), ['validate_solution', 'analyze_code', 'find_my_past_solutions', 'search_my_notes', 'get_my_learning_profile', 'find_my_similar_mistakes', 'query_dsa_knowledge_base']);
    assert.deepEqual(steps, ['guard', 'runTests', 'diagnose', 'recall', 'ground', 'remember', 'report']);
    assert.ok(a.report.nextReview?.nextReviewAt, 'a review was scheduled');
    assert.ok(!('analysis' in a) && !('code' in a), 'only the report and the trail are returned');

    const mem = await query('SELECT topic FROM learner_topic_memory WHERE user_id = $1', [alice]);
    assert.ok(mem.rows.length >= 1, 'the attempt was written to learner memory');

    const b = await service.coachAttempt({ userId: bob, problemKey: 'binary-search', code: BUGGY, language: 'python', traceId: `coach-${tag}-b` });
    assert.equal(b.report.similarPastSolution, null, 'Bob never sees Alice\'s solution');
    assert.ok(!JSON.stringify(b).includes('Search Insert Position'));
  });

  it('rejects anonymous callers and unknown problems', async () => {
    const service = new DsaApplicationService({ llmHarness: { async generateStructured() { throw new Error('x'); } } });
    await assert.rejects(service.coachAttempt({ userId: 'anonymous', problemKey: 'binary-search', code: 'x', language: 'python' }), (e) => e.statusCode === 401);
    await assert.rejects(service.coachAttempt({ userId: alice, problemKey: 'no-such-problem', code: 'x', language: 'python' }), (e) => e.statusCode === 404);
  });
});
