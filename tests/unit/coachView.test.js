// Coach panel helpers and wiring.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COACH_STEPS, stepStates, sourceLabel, verdictTone, bugName, reviewDateLabel } from '../../src/utils/coachView.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('Coach panel', () => {
  it('shows the same steps, in the same order, that the coach graph announces', () => {
    const announced = [...read('core/coachGraph.js').matchAll(/emit\(state, '(\w+)'/g)].map((m) => m[1]);
    assert.deepEqual(COACH_STEPS.map((s) => s.step), announced);
  });

  it('marks steps done, running and waiting', () => {
    assert.deepEqual(stepStates('recall').map((s) => s.state), ['done', 'done', 'done', 'running', 'waiting', 'waiting', 'waiting']);
    assert.ok(stepStates(null).every((s) => s.state === 'waiting'));
  });

  it('labels sources by where they came from', () => {
    assert.equal(sourceLabel({ origin: 'textbook', page: 41 }), 'Textbook p.41');
    assert.equal(sourceLabel({ origin: 'textbook', page: null }), 'Textbook');
    assert.equal(sourceLabel({ origin: 'my_notes' }), 'My notes');
    assert.equal(sourceLabel({ origin: 'my_past_solution' }), 'My past solution');
  });

  it('never shows an attempt that was not run as a success', () => {
    assert.equal(verdictTone({ status: 'passed', verified: true }), 'good');
    assert.equal(verdictTone({ status: 'failed', verified: true }), 'bad');
    assert.equal(verdictTone({ status: 'not_run', verified: false }), 'neutral');
    assert.equal(verdictTone({ status: 'passed', verified: false }), 'neutral');
  });

  it('uses plain words for bug types and review dates', () => {
    assert.equal(bugName('off_by_one'), 'off-by-one / boundary errors');
    assert.equal(bugName('some_new_bug'), 'some new bug');
    const now = new Date('2026-12-14T10:00:00Z');
    assert.equal(reviewDateLabel('2026-12-15T10:00:00Z', now), 'tomorrow');
    assert.equal(reviewDateLabel('2026-12-17T10:00:00Z', now), 'in 3 days');
    assert.equal(reviewDateLabel('bad', now), '');
  });

  it('the Workspace has a Coach me button wired to the streaming coach API', () => {
    const ws = read('src/components/ProblemSolverWorkspace.jsx');
    assert.match(ws, /Coach me/);
    assert.match(ws, /\/api\/v1\/coach\/stream/);
    assert.match(ws, /<CoachReport/);
    const panel = read('src/components/CoachReport.jsx');
    assert.match(panel, /How the coach worked/);
    assert.doesNotMatch(panel, /dangerouslySetInnerHTML/);
  });
});
