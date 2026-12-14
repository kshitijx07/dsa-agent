// Small, pure helpers for the Problem Brief and the solve-path stages (kept out of the components so they can be unit tested).
import { sourceLabel, bugName } from './coachView.js';

/** The brief's steps, in the order the server sends them. */
export const BRIEF_STEPS = [
  { step: 'guard', label: 'Checking the problem text' },
  { step: 'recall', label: 'Searching the textbook and your library' },
  { step: 'plan', label: 'Building your solve path' },
  { step: 'report', label: 'Writing your brief' },
];

export function briefStepLabel(currentStep) {
  return BRIEF_STEPS.find((s) => s.step === currentStep)?.label || BRIEF_STEPS[0].label;
}

/** The four stages of solving a problem here. */
export const STAGES = [
  { id: 1, name: 'Brief', hint: 'Retrieve what the textbook and your library say' },
  { id: 2, name: 'Solve', hint: 'Follow the cited steps and write your code' },
  { id: 3, name: 'Coach', hint: 'Run the tests and find the missing idea' },
  { id: 4, name: 'Learn', hint: 'Save the lesson so the next brief finds it' },
];

/** Which stage the learner is at: each stage is reached only when the one before produced something. */
export function currentStage({ briefReady = false, coachDone = false, lessonSaved = false } = {}) {
  if (coachDone && lessonSaved) return 4;
  if (coachDone) return 3;
  return briefReady ? 2 : 1;
}

/** How many plan steps to show: one more per click, never past the end. */
export function nextRevealCount(shown, total) {
  return Math.max(0, Math.min(Number(total) || 0, (Number(shown) || 0) + 1));
}

/** Where a starter template came from, in the learner's words. */
export function templateSourceLabel(source) {
  if (source === 'past-submission') return 'Your past solution';
  if (source === 'private-rag-code') return 'Your code';
  if (source === 'rag-code-chunk') return 'Library code';
  return 'Template';
}

/** The "watch out" lines, built from learner memory. */
export function pitfallLines(pitfalls) {
  const lines = [];
  for (const b of pitfalls?.repeatedBugs || []) {
    lines.push(`You have made ${bugName(b.bug)} ${b.timesBefore} time${b.timesBefore === 1 ? '' : 's'} before.`);
  }
  for (const w of pitfalls?.weakTopics || []) {
    lines.push(`${String(w.topic).replace(/[-_]/g, ' ')} is a weak topic for you (${w.accuracyPct}% right so far).`);
  }
  return lines;
}

/** The body for POST /api/v1/lessons, taken from a coach report. Null when there is nothing worth saving. */
export function lessonPayload({ problemKey = null, problemTitle = '', language = 'python', report = null } = {}) {
  const idea = String(report?.missingIdea || '').trim();
  if (!report || report.verdict?.status === 'blocked' || idea.length < 10) return null;
  return {
    problemKey: problemKey || null,
    problemTitle: String(problemTitle || '').slice(0, 200),
    language,
    verdict: String(report.verdict?.label || '').slice(0, 200),
    headline: String(report.headline || '').slice(0, 300),
    missingIdea: idea.slice(0, 1200),
    hint: String(report.hint || '').slice(0, 800),
    bugTypes: (report.bugTypes || []).slice(0, 10),
    sources: (report.sources || []).slice(0, 8).map((s) => `${sourceLabel(s)}: ${s.heading || s.title}`.slice(0, 200)),
  };
}
