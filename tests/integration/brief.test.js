// The Problem Brief and lesson write-back against the real test database: a saved lesson is retrieved in
// its owner's next brief, and never in anyone else's.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { DsaApplicationService } from '../../services/dsaService.js';
import { SolveBriefSchema } from '../../core/briefingGraph.js';
import { checkDatabaseHealth, closePool, query } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const db = await checkDatabaseHealth().catch(() => ({ healthy: false }));
const skip = db.healthy ? false : 'test database not available (see .env.test.example)';
const tag = Date.now();
const alice = `brief-a-${tag}`;
const bob = `brief-b-${tag}`;

after(async () => {
  if (db.healthy) {
    await query('DELETE FROM sources WHERE source_key = ANY($1::text[])', [[`user-lessons-${alice}`, `user-lessons-${bob}`]]).catch(() => {});
    await query(`DELETE FROM audit_logs WHERE user_id = ANY($1::text[])`, [[alice, bob]]).catch(() => {});
  }
  await closePool();
  await cacheService.close();
});

const noModel = { async generateStructured({ schema, fallbackValue }) { if (fallbackValue === null || fallbackValue === undefined) throw new Error('no model in tests'); return { data: schema.parse(fallbackValue), tokens: 0, model: 'fallback' }; } };
const LESSON = {
  problemKey: 'binary-search',
  language: 'python',
  verdict: 'Verified by running 2 tests: 1 passed',
  headline: 'Your code fails the single-element test.',
  missingIdea: 'In binary search with a closed range the upper bound hi must start at n - 1, and the loop must shrink the sorted array range on every pass.',
  hint: 'Trace a sorted array with one element by hand.',
  bugTypes: ['off_by_one'],
  sources: ['Textbook: Binary Search'],
};

describe('Problem Brief end to end (real retrieval and lesson write-back)', { skip }, () => {
  it('a saved lesson comes back in its owner\'s next brief, and only theirs', async () => {
    const service = new DsaApplicationService({ llmHarness: noModel });

    const steps = [];
    const before = await service.briefProblem({ userId: alice, problemKey: 'binary-search', language: 'python', traceId: `brief-${tag}-1`, onEvent: (e) => steps.push(e.step) });
    SolveBriefSchema.parse(before.brief);
    assert.equal(before.problemKey, 'binary-search');
    assert.equal(before.brief.signedIn, true);
    assert.ok(before.brief.pattern.name.length > 0);
    assert.ok(before.brief.planSteps.length >= 1);
    assert.equal(before.brief.narrativeBy, 'rules', 'no model in tests: built from retrieved passages');
    assert.ok(!before.brief.sources.some((s) => s.origin === 'my_lesson'), 'no lesson saved yet');
    assert.deepEqual(steps, ['guard', 'recall', 'plan', 'report']);
    assert.deepEqual(before.trail.map((t) => t.tool), [
      'query_dsa_knowledge_base', 'find_starter_templates', 'recommend_next_problem',
      'search_my_notes', 'find_my_past_solutions', 'get_my_learning_profile', 'find_my_similar_mistakes',
    ]);

    const again = await service.briefProblem({ userId: alice, problemKey: 'binary-search', language: 'python', traceId: `brief-${tag}-2` });
    assert.equal(again.cached, true, 'an unchanged library reuses the brief');

    const saved = await service.saveLessonCard({ ...LESSON, userId: alice });
    assert.equal(saved.note.docType, 'lesson');
    assert.equal(saved.persisted, 'pgvector');
    assert.equal(saved.note.title, 'Lesson: Binary Search', 'the title comes from the catalog, not from the caller');

    const after1 = await service.briefProblem({ userId: alice, problemKey: 'binary-search', language: 'python', traceId: `brief-${tag}-3` });
    assert.equal(after1.cached, false, 'saving a lesson rebuilds the brief at once');
    const mine = after1.brief.sources.filter((s) => s.origin === 'my_lesson');
    assert.equal(mine.length, 1, 'Alice sees her saved lesson');
    assert.match(mine[0].snippet, /upper bound hi must start at n - 1/);
    assert.ok(after1.brief.planSteps.some((s) => s.citationId === mine[0].citationId), 'and a solve-path step quotes it');

    await service.saveLessonCard({ ...LESSON, userId: alice, missingIdea: `${LESSON.missingIdea} Checked twice.` });
    const docs = await query(`SELECT d.id FROM documents d WHERE d.owner_user_id = $1 AND d.doc_type = 'lesson' AND d.is_deleted = FALSE`, [alice]);
    assert.equal(docs.rows.length, 1, 'one lesson per learner and problem: saving again replaces it');

    const b = await service.briefProblem({ userId: bob, problemKey: 'binary-search', language: 'python', traceId: `brief-${tag}-b` });
    assert.ok(!b.brief.sources.some((s) => s.origin === 'my_lesson'), 'Bob never sees Alice\'s lesson');
    assert.ok(!JSON.stringify(b).includes('upper bound hi must start'));

    const anon = await service.briefProblem({ problemKey: 'binary-search', language: 'python', traceId: `brief-${tag}-anon` });
    assert.equal(anon.brief.signedIn, false);
    assert.deepEqual(anon.trail.map((t) => t.tool), ['query_dsa_knowledge_base', 'find_starter_templates', 'recommend_next_problem']);
    assert.ok(anon.brief.sources.every((s) => s.origin === 'textbook'));
  });

  it('rejects unknown problems, empty custom problems and anonymous lesson saves', async () => {
    const service = new DsaApplicationService({ llmHarness: noModel });
    await assert.rejects(service.briefProblem({ userId: alice, problemKey: 'no-such-problem' }), (e) => e.statusCode === 404);
    await assert.rejects(service.briefProblem({ userId: alice, problemStatement: 'hi' }), (e) => e.statusCode === 400);
    await assert.rejects(service.saveLessonCard({ ...LESSON, userId: 'anonymous' }), (e) => e.statusCode === 401);
    await assert.rejects(service.saveLessonCard({ ...LESSON, userId: alice, problemKey: 'no-such-problem' }), (e) => e.statusCode === 404);
  });
});
