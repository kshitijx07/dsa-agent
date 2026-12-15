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

const shortDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const topicWords = (t) => String(t || '').replace(/[-_]+/g, ' ').trim();

/** One line naming a past mistake from Mistake Memory: which problem, when, and how it relates. */
export function pastMistakeLine(m) {
  if (!m) return '';
  const when = m.date ? ` (${shortDate(m.date)})` : '';
  if (m.match === 'same_mistake') {
    return `Same mistake as your attempt on ${m.problemTitle}${when}: ${(m.sharedBugTypes || []).map(bugName).join(', ')}.`;
  }
  const bugs = (m.bugTypes || []).length ? `: ${m.bugTypes.map(bugName).join(', ')}` : '';
  return `Your attempt on ${m.problemTitle}${when}, also about ${(m.sharedTopics || []).map(topicWords).join(', ')}, went wrong${bugs}.`;
}

/** What fixed that past mistake, in words. */
export function fixLine(fix) {
  if (!fix) return 'You have not saved a lesson or a passing attempt for it yet.';
  return fix.origin === 'my_lesson' ? `What fixed it, in your lesson: "${fix.text}"` : `What fixed it: ${fix.text}`;
}

/** The textbook coverage badge: which pages cover the topic, or that the textbook does not. Null when unknown. */
export function coverageBadge(bookCoverage, sources = []) {
  if (bookCoverage === 'covered') {
    const pages = [...new Set(sources.filter((s) => s.origin === 'textbook' && s.page).map((s) => s.page))].sort((a, b) => a - b);
    return { tone: 'ok', label: pages.length ? `In your textbook: p.${pages.join(', p.')}` : 'In your textbook' };
  }
  if (bookCoverage === 'not_covered') return { tone: 'gap', label: 'Not in your textbook' };
  return null;
}

/** A note the learner writes to fill a gap in the textbook: tagged with the problem's topics so retrieval finds it. */
export function gapNotePayload({ gapTopics = [], problemTitle = '', text = '' }) {
  const body = String(text || '').trim();
  if (body.length < 20 || gapTopics.length === 0) return null;
  const name = gapTopics.map(topicWords).join(', ');
  const slug = gapTopics.join('-').replace(/[^a-z0-9-]+/gi, '-').slice(0, 60) || 'topic';
  return {
    title: `My notes: ${name}`,
    fileName: `${slug}-notes.md`,
    contentText: `# ${name}\n\nWritten while solving ${problemTitle || 'a problem'}.\n\n${body}`,
    topics: gapTopics.slice(0, 12),
    language: 'agnostic',
  };
}

/** Revision pack: what each card kind asks of the learner. */
export const CARD_KIND_LABEL = {
  recall: 'Recall your lesson',
  spot_the_bug: 'Spot the bug in your old code',
  read: 'Re-read the textbook',
};

/** Why a topic is in the revision pack. */
export function revisionReason(t) {
  if (t.reason === 'due') return t.nextReviewAt ? `Review due ${shortDate(t.nextReviewAt)}` : 'Review due';
  if (t.reason === 'weak') return t.accuracyPct != null ? `Weak topic: ${t.accuracyPct}% right so far` : 'Weak topic';
  return 'You got it wrong recently';
}
