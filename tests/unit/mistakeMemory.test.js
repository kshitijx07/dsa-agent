// Mistake Memory and the Revision Pack: the pure rules (what counts as a mistake, how attempts relate,
// what the cards say). Storage and retrieval are covered by tests/integration/mistakeMemory.test.js.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  attemptOutcome,
  buildAttemptText,
  codeExcerpt,
  relateAttempt,
  lessonIdea,
  describePastMistake,
  pickRevisionTopics,
  buildRevisionCards,
  RevisionTopicSchema,
} from '../../core/mistakeMemory.js';
import { classifyBugPatterns } from '../../services/learnerMemoryService.js';

const verdict = (status, verified = true) => ({ status, verified, label: status });

describe('attemptOutcome', () => {
  it('trusts a test run: failed, compile error and timeout are mistakes; passed is a pass', () => {
    assert.deepEqual(attemptOutcome({ verdict: verdict('failed'), bugTypes: [] }), { status: 'failed', verified: true, passed: false, failed: true, bugTypes: [] });
    assert.equal(attemptOutcome({ verdict: verdict('timeout') }).failed, true);
    assert.equal(attemptOutcome({ verdict: verdict('passed') }).passed, true);
  });

  it('without a run, counts a mistake only when a bug was named, and never counts a pass', () => {
    assert.equal(attemptOutcome({ verdict: verdict('not_run', false), bugTypes: ['off_by_one'] }).failed, true);
    const clean = attemptOutcome({ verdict: verdict('not_run', false), bugTypes: [] });
    assert.equal(clean.failed, false);
    assert.equal(clean.passed, false);
  });
});

describe('attempt text and excerpts', () => {
  it('puts what went wrong before the code, which is what gets searched', () => {
    const text = buildAttemptText({
      problem: { key: 'binary-search', title: 'Binary Search', topics: ['binary-search'] },
      code: 'def solve(nums, t):\n  hi = len(nums)',
      language: 'python',
      report: { verdict: verdict('failed'), bugTypes: ['off_by_one'], headline: 'Fails case_2.', missingIdea: 'hi must start at n - 1.' },
    });
    assert.ok(text.indexOf('Mistake type: off-by-one') < text.indexOf('Code (python)'));
    assert.match(text, /The idea I was missing: hi must start at n - 1\./);
    assert.match(text, /^# Attempt: Binary Search \(binary-search\)/);
  });

  it('cuts long code and says so', () => {
    const long = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    const ex = codeExcerpt(`\n\n${long}`, 5);
    assert.equal(ex.split('\n').length, 6);
    assert.ok(ex.startsWith('line 0'));
    assert.ok(ex.endsWith('...'));
  });
});

describe('relateAttempt', () => {
  it('a shared bug type is "the same mistake"; a shared specific topic is "related"; arrays alone is nothing', () => {
    const meta = { bugTypes: ['off_by_one'] };
    assert.equal(relateAttempt(meta, ['arrays', 'binary-search'], { bugTypes: ['off_by_one'], topics: ['arrays'] }).match, 'same_mistake');
    const rel = relateAttempt({ bugTypes: [] }, ['arrays', 'binary-search', 'attempt'], { bugTypes: [], topics: ['binary-search', 'dynamic-programming'] });
    assert.equal(rel.match, 'related_topic');
    assert.deepEqual(rel.sharedTopics, ['binary-search']);
    assert.equal(relateAttempt({ bugTypes: [] }, ['arrays'], { topics: ['arrays'] }).match, 'none');
  });

  it('describes the past mistake with the problem and the date', () => {
    const m = { match: 'same_mistake', sharedBugTypes: ['off_by_one'], sharedTopics: [], bugTypes: ['off_by_one'], problemTitle: 'Search Insert Position', date: '2026-12-03T10:00:00.000Z' };
    assert.equal(describePastMistake(m), 'You made the same mistake (off-by-one or boundary error) on "Search Insert Position" on 2026-12-03.');
  });
});

describe('lessonIdea', () => {
  it('reads the idea line of a saved lesson, whatever comes after it', () => {
    const text = '# Lesson: Binary Search (binary-search)\n\nThe idea I was missing: hi must start at n - 1.\n\nNext time: trace a one-element array.';
    assert.equal(lessonIdea(text), 'hi must start at n - 1.');
    assert.equal(lessonIdea('# Title\nJust a note.'), 'Just a note.');
  });
});

describe('Revision pack', () => {
  it('orders topics: due reviews, then weak topics, then topics of recent mistakes; no duplicates, at most the limit', () => {
    const profile = {
      dueReviews: [{ topic: 'binary-search', nextReviewAt: '2026-12-15T00:00:00.000Z', accuracy: 0.5 }],
      weakTopics: [{ topic: 'binary-search', accuracy: 0.5 }, { topic: 'graphs', accuracy: 0.2 }],
    };
    const recent = [{ topics: ['arrays', 'dynamic-programming', 'attempt'] }];
    const picked = pickRevisionTopics(profile, recent, 5);
    assert.deepEqual(picked.map((t) => [t.topic, t.reason]), [['binary-search', 'due'], ['graphs', 'weak'], ['dynamic-programming', 'recent_mistake']]);
    assert.equal(picked[0].accuracyPct, 50);
    assert.equal(pickRevisionTopics(profile, recent, 1).length, 1);
  });

  it('builds cards only from what was found: a lesson, a past mistake, a textbook passage', () => {
    const cards = buildRevisionCards({
      lesson: { title: 'Lesson: Binary Search', content: 'The idea I was missing: hi must start at n - 1.' },
      mistake: { createdAt: '2026-12-03T10:00:00.000Z', metadata: { problemTitle: 'Search Insert Position', code: 'hi = len(nums)', bugTypes: ['off_by_one'], missingIdea: '' } },
      passage: { heading: '10.3 Summary', title: 'DSA textbook', pageStart: 88, content: '[Section: x] Binary search halves the range.' },
    });
    assert.deepEqual(cards.map((c) => [c.kind, c.origin]), [['recall', 'my_lesson'], ['spot_the_bug', 'my_attempt'], ['read', 'textbook']]);
    assert.equal(cards[0].prompt, 'Binary Search: what was the idea you were missing?');
    assert.equal(cards[0].answer, 'hi must start at n - 1.');
    assert.equal(cards[1].code, 'hi = len(nums)');
    assert.equal(cards[1].answer, 'It had off-by-one or boundary error.');
    assert.match(cards[1].prompt, /Search Insert Position" \(2026-12-03\)/);
    assert.equal(cards[2].page, 88);
    assert.equal(cards[2].answer, 'Binary search halves the range.');
    assert.deepEqual(buildRevisionCards({}), [], 'nothing found, no cards: nothing is made up');
    RevisionTopicSchema.parse({ topic: 'binary-search', label: 'binary search', reason: 'due', nextReviewAt: null, accuracyPct: 50, coverage: 'covered', cards });
  });
});
describe('Fixes found in the live run', () => {
  it('counts an unrun attempt as a mistake when the analysis found a bug it could not name', () => {
    const out = attemptOutcome({ verdict: verdict('not_run', false), bugTypes: [], suspectedBug: true });
    assert.equal(out.failed, true);
    assert.equal(out.passed, false);
  });

  it('names "out-of-bounds" wording from the analyzer as an off-by-one error', () => {
    assert.deepEqual(classifyBugPatterns(['Your high pointer is initialized outside the valid array bounds.']), ['off_by_one']);
    assert.deepEqual(classifyBugPatterns(['The binary search has an out-of-bounds error with the high pointer.']), ['off_by_one']);
    assert.deepEqual(classifyBugPatterns(['nums[mid] reads past the end of the array']), ['off_by_one']);
  });

  it('revises specific topics only, from every topic row of the profile', () => {
    const now = Date.parse('2026-12-14T12:00:00.000Z');
    const profile = {
      // The short lists were cut off before "binary-search"; the full rows still have it.
      dueReviews: [{ topic: 'arrays' }, { topic: 'searching' }],
      weakTopics: [],
      topics: [
        { topic: 'arrays', accuracy: 0, lastQuality: 2, nextReviewAt: '2026-12-15T00:00:00.000Z' },
        { topic: 'searching', accuracy: 0, lastQuality: 2, nextReviewAt: '2026-12-15T00:00:00.000Z' },
        { topic: 'binary-search', accuracy: 0, lastQuality: 2, nextReviewAt: '2026-12-15T01:00:00.000Z' },
        { topic: 'dynamic-programming', accuracy: 0.5, lastQuality: 4, nextReviewAt: '2026-12-30T00:00:00.000Z' },
      ],
    };
    const picked = pickRevisionTopics(profile, [], 5, now);
    assert.deepEqual(picked.map((t) => [t.topic, t.reason]), [['binary-search', 'due'], ['dynamic-programming', 'weak']]);
    assert.equal(picked[1].accuracyPct, 50);
  });
});
