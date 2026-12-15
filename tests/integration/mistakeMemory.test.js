// Mistake Memory, the coverage gate and the revision pack against the real test database.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { DsaApplicationService } from '../../services/dsaService.js';
import { topicsInPassage } from '../../core/grounding.js';
import { checkDatabaseHealth, closePool, query } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const db = await checkDatabaseHealth().catch(() => ({ healthy: false }));
const skip = db.healthy ? false : 'test database not available (see .env.test.example)';
const tag = Date.now();
const alice = `mm-a-${tag}`;
const bob = `mm-b-${tag}`;

after(async () => {
  if (db.healthy) {
    const keys = [alice, bob].flatMap((u) => [`user-attempts-${u}`, `user-lessons-${u}`]);
    await query('DELETE FROM sources WHERE source_key = ANY($1::text[])', [keys]).catch(() => {});
    await query('DELETE FROM learner_topic_memory WHERE user_id = ANY($1::text[])', [[alice, bob]]).catch(() => {});
    await query('DELETE FROM audit_logs WHERE user_id = ANY($1::text[])', [[alice, bob]]).catch(() => {});
  }
  await closePool();
  await cacheService.close();
});

const noModel = { async generateStructured({ schema, fallbackValue }) { if (fallbackValue === null || fallbackValue === undefined) throw new Error('no model in tests'); return { data: schema.parse(fallbackValue), tokens: 0, model: 'fallback' }; } };
const BINARY = { key: 'binary-search', title: 'Binary Search', statement: 'Find target in a sorted array.', topics: ['arrays', 'searching', 'binary-search'] };
const BUGGY = 'def solve(nums, target):\n    lo, hi = 0, len(nums)\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if nums[mid] == target:\n            return mid\n        if nums[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1';
const FAILED = {
  verdict: { status: 'failed', verified: true, label: 'Verified by running 2 tests: 1 passed', testsPassed: 1, testsTotal: 2, firstFailure: null },
  bugTypes: ['off_by_one'],
  headline: 'Your code fails the test "single_element".',
  missingIdea: 'With a closed range the upper bound hi must start at len(nums) - 1, or nums[mid] reads past the end.',
};

describe('Mistake Memory end to end', { skip }, () => {
  const service = new DsaApplicationService({ llmHarness: noModel });

  it('finds Alice\'s earlier mistake on another problem, with her lesson as the fix, and never shows it to Bob', async () => {
    const saved = await service.recordAttempt({ userId: alice, problem: BINARY, code: BUGGY, language: 'python', report: FAILED });
    assert.equal(saved.docType, 'attempt');
    await service.saveLessonCard({ userId: alice, problemKey: 'binary-search', language: 'python', missingIdea: FAILED.missingIdea, bugTypes: ['off_by_one'] });

    // Now Alice writes the same bug on a different problem that is also about binary search.
    const now = BUGGY.replace('solve', 'length_of_lis');
    const res = await service.findSimilarMistakes({ userId: alice, code: now, problemKey: 'longest-increasing-subsequence', bugTypes: ['off_by_one'] });
    assert.equal(res.matches.length, 1);
    const m = res.matches[0];
    assert.equal(m.match, 'same_mistake');
    assert.deepEqual(m.sharedBugTypes, ['off_by_one']);
    assert.equal(m.problemTitle, 'Binary Search');
    assert.equal(m.verified, true);
    assert.match(m.code, /hi = 0, len\(nums\)/);
    assert.equal(m.fix?.origin, 'my_lesson');
    assert.match(m.fix.text, /hi must start at len\(nums\) - 1/);

    assert.deepEqual((await service.findSimilarMistakes({ userId: bob, code: now, problemKey: 'longest-increasing-subsequence', bugTypes: ['off_by_one'] })).matches, [], 'Bob never sees Alice\'s attempts');
    assert.deepEqual((await service.findSimilarMistakes({ userId: alice, code: BUGGY, problemKey: 'binary-search', bugTypes: ['off_by_one'] })).matches, [], 'the same problem is left out');
  });

  it('keeps attempts out of ordinary searches: knowledge base, notes and templates', async () => {
    const all = await service.queryKnowledgeBase({ query: BUGGY, topK: 10, userId: alice });
    assert.ok(!all.matches.some((x) => x.docType === 'attempt'));
    const notes = await service.queryKnowledgeBase({ query: BUGGY, topK: 10, userId: alice, filters: { visibility: 'private' } });
    assert.ok(!notes.matches.some((x) => x.docType === 'attempt'));
    assert.ok(notes.matches.some((x) => x.docType === 'lesson'), 'the lesson is still found');
  });

  it('keeps only the newest 3 attempts per problem', async () => {
    for (let i = 0; i < 4; i += 1) {
      await service.recordAttempt({ userId: alice, problem: BINARY, code: `${BUGGY}\n# try ${i}`, language: 'python', report: FAILED });
    }
    const left = await query(`SELECT COUNT(*)::int AS n FROM documents WHERE owner_user_id = $1 AND doc_type = 'attempt' AND is_deleted = FALSE AND metadata->>'problemKey' = 'binary-search'`, [alice]);
    assert.equal(left.rows[0].n, 3);
  });

  it('builds Alice\'s revision pack from her own lesson and mistake', async () => {
    const pack = await service.buildRevisionPack({ userId: alice });
    const topic = pack.topics.find((t) => t.topic === 'binary-search');
    assert.ok(topic, 'the topic of her recent mistake is in the pack');
    assert.deepEqual(topic.cards.filter((c) => c.origin !== 'textbook').map((c) => c.kind), ['recall', 'spot_the_bug']);
    assert.match(topic.cards[0].answer, /hi must start at len\(nums\) - 1/);
    assert.match(topic.cards[1].code, /len\(nums\)/);
    if (topic.coverage !== 'covered') assert.ok(!topic.cards.some((c) => c.origin === 'textbook'), 'no textbook card without coverage');
    await assert.rejects(service.buildRevisionPack({ userId: 'anonymous' }), (e) => e.statusCode === 401);
    const bobs = await service.buildRevisionPack({ userId: bob });
    assert.ok(!JSON.stringify(bobs).includes('len(nums) - 1'), 'Bob\'s pack has none of Alice\'s material');
  });

  it('the coverage gate keeps only textbook passages that name the topic', async () => {
    const r = await service.queryKnowledgeBase({ query: 'binary search sorted array', topK: 5, userId: 'anonymous', focusTopics: BINARY.topics });
    assert.ok(['covered', 'not_covered', 'unknown'].includes(r.coverage));
    for (const m of r.matches) assert.ok(topicsInPassage(m, BINARY.topics).length > 0, `"${m.heading}" names the topic`);
  });
});
