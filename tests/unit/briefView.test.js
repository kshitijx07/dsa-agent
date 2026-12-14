// Pure helpers behind the Problem Brief panel and the four solving stages, plus the wiring in the Workspace.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRIEF_STEPS, briefStepLabel, STAGES, currentStage, nextRevealCount, templateSourceLabel, pitfallLines, lessonPayload } from '../../src/utils/briefView.js';
import { sourceLabel } from '../../src/utils/coachView.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('briefView helpers', () => {
  it('labels the running step and falls back to the first one', () => {
    assert.deepEqual(BRIEF_STEPS.map((s) => s.step), ['guard', 'recall', 'plan', 'report']);
    assert.equal(briefStepLabel('plan'), 'Building your solve path');
    assert.equal(briefStepLabel(null), 'Checking the problem text');
  });

  it('a stage is reached only when the one before produced something', () => {
    assert.deepEqual(STAGES.map((s) => s.name), ['Brief', 'Solve', 'Coach', 'Learn']);
    assert.equal(currentStage({}), 1);
    assert.equal(currentStage({ briefReady: true }), 2);
    assert.equal(currentStage({ briefReady: true, coachDone: true }), 3);
    assert.equal(currentStage({ briefReady: true, coachDone: true, lessonSaved: true }), 4);
    assert.equal(currentStage({ lessonSaved: true }), 1, 'a saved flag without a coach report is not stage 4');
  });

  it('reveals one more step per click and never past the end', () => {
    assert.equal(nextRevealCount(1, 4), 2);
    assert.equal(nextRevealCount(4, 4), 4);
    assert.equal(nextRevealCount(0, 0), 0);
  });

  it('names sources and templates in the learner\'s words', () => {
    assert.equal(sourceLabel({ origin: 'my_lesson' }), 'My lesson');
    assert.equal(templateSourceLabel('past-submission'), 'Your past solution');
    assert.equal(templateSourceLabel('private-rag-code'), 'Your code');
    assert.equal(templateSourceLabel('curated'), 'Template');
  });

  it('writes the watch-out lines from learner memory', () => {
    assert.deepEqual(
      pitfallLines({ repeatedBugs: [{ bug: 'off_by_one', timesBefore: 3 }, { bug: 'integer_overflow', timesBefore: 1 }], weakTopics: [{ topic: 'binary-search', accuracyPct: 40 }] }),
      [
        'You have made off-by-one / boundary errors 3 times before.',
        'You have made integer overflow 1 time before.',
        'binary search is a weak topic for you (40% right so far).',
      ]
    );
    assert.deepEqual(pitfallLines(null), []);
  });

  it('builds the lesson from the coach report, and refuses when there is nothing to save', () => {
    const report = {
      verdict: { status: 'failed', label: 'Verified by running 2 tests: 1 passed' },
      headline: 'Your code fails the test "case_2".',
      missingIdea: 'With a closed range, hi must start at n - 1.',
      hint: 'Trace the single-element case by hand.',
      bugTypes: ['off_by_one'],
      sources: [{ origin: 'textbook', page: 41, heading: 'Binary Search invariants', title: 'DSA Reference' }],
    };
    assert.deepEqual(lessonPayload({ problemKey: 'binary-search', problemTitle: 'Binary Search', language: 'python', report }), {
      problemKey: 'binary-search',
      problemTitle: 'Binary Search',
      language: 'python',
      verdict: 'Verified by running 2 tests: 1 passed',
      headline: 'Your code fails the test "case_2".',
      missingIdea: 'With a closed range, hi must start at n - 1.',
      hint: 'Trace the single-element case by hand.',
      bugTypes: ['off_by_one'],
      sources: ['Textbook p.41: Binary Search invariants'],
    });
    assert.equal(lessonPayload({ report: null }), null);
    assert.equal(lessonPayload({ report: { ...report, missingIdea: 'short' } }), null);
    assert.equal(lessonPayload({ report: { ...report, verdict: { status: 'blocked' } } }), null);
  });
});

describe('Workspace wiring', () => {
  it('opens every problem with a brief and offers the lesson write-back', () => {
    const ws = read('src/components/ProblemSolverWorkspace.jsx');
    assert.match(ws, /\/api\/v1\/brief\/stream/);
    assert.match(ws, /<SolveBrief/);
    assert.match(ws, /onSaveLesson=\{handleSaveLesson\}/);
    assert.match(ws, /aria-label="Solving stages"/);
    assert.doesNotMatch(ws, /\/api\/v1\/hints/, 'loose hints are replaced by the cited solve path');

    const panel = read('src/components/SolveBrief.jsx');
    assert.match(panel, /From your library/);
    assert.match(panel, /Show next step/);
    assert.match(panel, /How this brief was built/);
    assert.doesNotMatch(panel, /dangerouslySetInnerHTML/);
    assert.match(read('src/components/CoachReport.jsx'), /Save this lesson/);
    assert.match(read('src/utils/apiClient.js'), /\/api\/v1\/lessons/);
  });
});
