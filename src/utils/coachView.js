// Small, pure helpers for the Coach panel (kept out of the component so they can be unit tested).

/** The coach's steps, in the order the server sends them. */
export const COACH_STEPS = [
  { step: 'guard', label: 'Checking your input' },
  { step: 'runTests', label: 'Running your code on the tests' },
  { step: 'diagnose', label: 'Finding the bug and the complexity' },
  { step: 'recall', label: 'Checking your past solutions, notes and history' },
  { step: 'ground', label: 'Finding the idea in the textbook' },
  { step: 'remember', label: 'Updating your learning memory' },
  { step: 'report', label: 'Writing your coach report' },
];

/** Marks each step done / running / waiting from the last step the server announced. */
export function stepStates(currentStep) {
  const at = COACH_STEPS.findIndex((s) => s.step === currentStep);
  return COACH_STEPS.map((s, i) => ({ ...s, state: at < 0 ? 'waiting' : i < at ? 'done' : i === at ? 'running' : 'waiting' }));
}

/** Where a source came from, in the learner's words. */
export function sourceLabel(source) {
  if (source?.origin === 'my_notes') return 'My notes';
  if (source?.origin === 'my_lesson') return 'My lesson';
  if (source?.origin === 'my_past_solution') return 'My past solution';
  if (source?.origin === 'my_attempt') return 'My attempt';
  return source?.page ? `Textbook p.${source.page}` : 'Textbook';
}

/** Colour of the verdict badge. "Not run" is never shown as success. */
export function verdictTone(verdict) {
  if (!verdict?.verified) return verdict?.status === 'blocked' ? 'bad' : 'neutral';
  return verdict.status === 'passed' ? 'good' : 'bad';
}

const BUG_NAMES = {
  integer_overflow: 'integer overflow',
  off_by_one: 'off-by-one / boundary errors',
  one_based_indexing: 'mixing 0-based and 1-based indexes',
  unvisited_cycles: 'not tracking visited nodes',
  missing_base_case: 'missing base case or empty-input check',
  tle_bruteforce: 'brute force that is too slow',
  state_mutation: 'changing shared state by accident',
};
export const bugName = (key) => BUG_NAMES[key] || String(key || '').replace(/_/g, ' ');

export function reviewDateLabel(iso, now = new Date()) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  const days = Math.round((d.getTime() - now.getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

export const toolLabel = (tool) => String(tool || '').replace(/_/g, ' ');
