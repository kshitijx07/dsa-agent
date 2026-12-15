// View helpers for Mistake Memory, textbook coverage and the Revision Pack, plus their wiring in the app.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastMistakeLine, fixLine, coverageBadge, gapNotePayload, revisionReason, CARD_KIND_LABEL } from '../../src/utils/briefView.js';
import { sourceLabel } from '../../src/utils/coachView.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Mistake Memory lines', () => {
  const m = { match: 'same_mistake', problemTitle: 'Binary Search', date: '2026-12-03T10:00:00.000Z', sharedBugTypes: ['off_by_one'], sharedTopics: [], bugTypes: ['off_by_one'] };

  it('names the problem, the date and the shared bug', () => {
    assert.match(pastMistakeLine(m), /^Same mistake as your attempt on Binary Search \(.+\): off-by-one/);
    const rel = pastMistakeLine({ ...m, match: 'related_topic', sharedBugTypes: [], sharedTopics: ['binary-search'], date: null });
    assert.match(rel, /^Your attempt on Binary Search, also about binary search, went wrong: off-by-one/);
  });

  it('says what fixed it, or that nothing was saved', () => {
    assert.equal(fixLine({ origin: 'my_lesson', text: 'hi = n - 1' }), 'What fixed it, in your lesson: "hi = n - 1"');
    assert.equal(fixLine({ origin: 'my_attempt', text: 'Your later attempt passed all 4 tests.' }), 'What fixed it: Your later attempt passed all 4 tests.');
    assert.match(fixLine(null), /not saved a lesson/);
    assert.equal(sourceLabel({ origin: 'my_attempt' }), 'My attempt');
  });
});

describe('Textbook coverage badge and the gap note', () => {
  it('lists the pages that cover the topic, or says the textbook does not', () => {
    const sources = [{ origin: 'textbook', page: 88 }, { origin: 'textbook', page: 41 }, { origin: 'textbook', page: 88 }, { origin: 'my_notes', page: null }];
    assert.deepEqual(coverageBadge('covered', sources), { tone: 'ok', label: 'In your textbook: p.41, p.88' });
    assert.deepEqual(coverageBadge('not_covered', []), { tone: 'gap', label: 'Not in your textbook' });
    assert.equal(coverageBadge('unknown', sources), null);
  });

  it('tags the gap note with the topics, so the rebuilt brief retrieves it', () => {
    assert.equal(gapNotePayload({ gapTopics: ['dynamic-programming'], text: 'too short' }), null);
    assert.equal(gapNotePayload({ gapTopics: [], text: 'x'.repeat(40) }), null);
    const p = gapNotePayload({ gapTopics: ['dynamic-programming'], problemTitle: 'Coin Change', text: 'dp[a] = min over coins of dp[a - c] + 1' });
    assert.deepEqual(p.topics, ['dynamic-programming']);
    assert.equal(p.fileName, 'dynamic-programming-notes.md');
    assert.equal(p.title, 'My notes: dynamic programming');
    assert.match(p.contentText, /Written while solving Coin Change\./);
  });
});

describe('Revision pack labels', () => {
  it('explains why each topic is there', () => {
    assert.match(revisionReason({ reason: 'due', nextReviewAt: '2026-12-15T00:00:00.000Z' }), /^Review due /);
    assert.equal(revisionReason({ reason: 'weak', accuracyPct: 40 }), 'Weak topic: 40% right so far');
    assert.equal(revisionReason({ reason: 'recent_mistake' }), 'You got it wrong recently');
    assert.deepEqual(Object.keys(CARD_KIND_LABEL), ['recall', 'spot_the_bug', 'read']);
  });
});

describe('Wiring in the app', () => {
  it('the Revise page has a route and a nav item, and rates topics through the review API', () => {
    assert.match(read('src/App.jsx'), /'\/revision': 'revision'/);
    assert.match(read('src/components/Header.jsx'), /id: 'revision', label: 'Revise'/);
    const page = read('src/components/RevisionPack.jsx');
    assert.match(page, /getRevisionPackRequest/);
    assert.match(page, /submitLearnerReviewRequest\(\{ topic, quality: remembered \? 5 : 2 \}\)/);
  });

  it('the brief and the coach report show past mistakes; the brief saves gap notes and rebuilds', () => {
    assert.match(read('src/components/SolveBrief.jsx'), /<PastMistakeCard/);
    assert.match(read('src/components/CoachReport.jsx'), /<PastMistakeCard key=\{m\.documentId\} mistake=\{m\} currentCode=\{currentCode\}/);
    const ws = read('src/components/ProblemSolverWorkspace.jsx');
    assert.match(ws, /onSaveGapNote=\{async \(payload\) => \{/);
    assert.match(ws, /await uploadNoteRequest\(payload\);\s+await loadBrief\(/);
  });
});
