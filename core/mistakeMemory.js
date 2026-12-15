import { z } from 'zod';
import { topicPatterns, topicName } from './grounding.js';

/**
 * Mistake Memory: every Coach run is kept in the learner's private library as an "attempt" document, so a
 * later run can retrieve the learner's own earlier code by similarity and say "you made this mistake on X
 * before, and this is what fixed it". These helpers are pure; dsaService does the storage and retrieval.
 */

export const BUG_WORDS = {
  integer_overflow: 'integer overflow',
  off_by_one: 'off-by-one or boundary error',
  one_based_indexing: 'mixing 0-based and 1-based indexes',
  unvisited_cycles: 'not tracking visited nodes',
  missing_base_case: 'missing base case or empty-input check',
  tle_bruteforce: 'brute force that is too slow',
  state_mutation: 'changing shared state by accident',
};
export const bugWords = (b) => BUG_WORDS[b] || String(b || '').replace(/_/g, ' ');

const RAN = ['passed', 'failed', 'compile_error', 'timeout'];

/**
 * What a Coach verdict says about the attempt. A run that was verified by tests is a fact; without a run,
 * the attempt counts as a mistake only when the analysis found a bug (named or not), and never as a pass.
 */
export function attemptOutcome(report = {}) {
  const status = String(report?.verdict?.status || 'not_run');
  const verified = Boolean(report?.verdict?.verified) && RAN.includes(status);
  const bugTypes = Array.isArray(report?.bugTypes) ? report.bugTypes.map(String) : [];
  const passed = verified && status === 'passed';
  const failed = verified ? status !== 'passed' : bugTypes.length > 0 || report?.suspectedBug === true;
  return { status, verified, passed, failed, bugTypes };
}

/** The first lines of the learner's code, for showing next to their current attempt. */
export function codeExcerpt(code, maxLines = 14) {
  const lines = String(code || '').replace(/\r\n/g, '\n').split('\n');
  while (lines.length > 0 && !lines[0].trim()) lines.shift();
  const cut = lines.slice(0, maxLines);
  return (cut.join('\n') + (lines.length > maxLines ? '\n...' : '')).trimEnd();
}

/** The text that is embedded and searched: what went wrong first, then the code. */
export function buildAttemptText({ problem = {}, code = '', language = 'python', report = {} }) {
  const out = attemptOutcome(report);
  const line = (label, value) => (String(value || '').trim() ? `${label}: ${String(value).trim()}` : '');
  return [
    `# Attempt: ${problem.title || 'Custom problem'}${problem.key ? ` (${problem.key})` : ''}`,
    line('Result', report?.verdict?.label || out.status),
    line('Mistake type', out.bugTypes.map(bugWords).join(', ')),
    line('What went wrong', report?.headline),
    line('The idea I was missing', out.failed ? report?.missingIdea : ''),
    line('Topics', (problem.topics || []).join(', ')),
    `Code (${language}):\n${String(code || '').slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Topic tags specific enough to say two problems are about the same thing ("arrays" is not). */
export const specificTopics = (topics = []) => [...new Set((topics || []).map(String).filter((t) => topicPatterns(t).length > 0))];

/**
 * How a past attempt relates to the current one.
 *   same_mistake  it had a bug type the current attempt has
 *   related_topic it was on a problem with a specific topic in common
 *   none          retrieval found it, but nothing ties it to this attempt: not shown
 */
export function relateAttempt(meta = {}, docTopics = [], { bugTypes = [], topics = [] } = {}) {
  const theirBugs = new Set((meta.bugTypes || []).map(String));
  const sharedBugTypes = [...new Set(bugTypes.map(String))].filter((b) => theirBugs.has(b));
  const mine = new Set(specificTopics(topics));
  const sharedTopics = specificTopics(docTopics).filter((t) => mine.has(t));
  const match = sharedBugTypes.length > 0 ? 'same_mistake' : sharedTopics.length > 0 ? 'related_topic' : 'none';
  return { match, sharedBugTypes, sharedTopics };
}

/** "The idea I was missing: ..." from a saved lesson's text, or its first real line. */
export function lessonIdea(text) {
  const s = String(text || '');
  const m = s.match(/The idea I was missing:\s*([\s\S]*?)(?:\n\s*\n|\n[A-Z][\w ]{2,30}:|$)/);
  if (m && m[1].trim()) return m[1].replace(/\s+/g, ' ').trim().slice(0, 600);
  const first = s.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
  return String(first || '').slice(0, 600);
}

export const FixSchema = z.object({
  origin: z.enum(['my_lesson', 'my_attempt']),
  text: z.string(),
  code: z.string(),
});

export const PastMistakeSchema = z.object({
  documentId: z.string(),
  problemKey: z.string().nullable(),
  problemTitle: z.string(),
  date: z.string().nullable(),
  match: z.enum(['same_mistake', 'related_topic']),
  sharedBugTypes: z.array(z.string()),
  sharedTopics: z.array(z.string()),
  bugTypes: z.array(z.string()),
  verified: z.boolean(),
  whatWentWrong: z.string(),
  code: z.string(),
  fix: FixSchema.nullable(),
});

/** One sentence that names the past mistake, for reports and the brief. */
export function describePastMistake(m) {
  if (!m) return '';
  const when = m.date ? ` on ${new Date(m.date).toISOString().slice(0, 10)}` : '';
  if (m.match === 'same_mistake') {
    return `You made the same mistake (${m.sharedBugTypes.map(bugWords).join(', ')}) on "${m.problemTitle}"${when}.`;
  }
  return `Your attempt on "${m.problemTitle}"${when}, also about ${m.sharedTopics.map(topicName).join(', ')}, went wrong${m.bugTypes.length ? ` with ${m.bugTypes.map(bugWords).join(', ')}` : ''}.`;
}

/** The fix, in words: the learner's own lesson, or their later passing attempt. */
export function describeFix(fix) {
  if (!fix) return '';
  return fix.origin === 'my_lesson' ? `What fixed it then, in your own lesson: "${fix.text}"` : fix.text;
}

// ---------- Revision pack ----------

export const RevisionCardSchema = z.object({
  kind: z.enum(['recall', 'spot_the_bug', 'read']),
  prompt: z.string(),
  code: z.string(),
  answer: z.string(),
  origin: z.enum(['my_lesson', 'my_attempt', 'textbook']),
  sourceTitle: z.string(),
  page: z.number().nullable(),
});

export const RevisionTopicSchema = z.object({
  topic: z.string(),
  label: z.string(),
  reason: z.enum(['due', 'weak', 'recent_mistake']),
  nextReviewAt: z.string().nullable(),
  accuracyPct: z.number().nullable(),
  coverage: z.enum(['covered', 'not_covered', 'unknown']),
  cards: z.array(RevisionCardSchema),
});

/**
 * Which topics to revise, in order: reviews that are due, then weak topics, then topics of recent
 * mistakes. Only specific topics ("binary search", not "arrays"). At most `limit`, no duplicates.
 * Reads every topic row of the learner profile when it is there, not only the short due/weak lists.
 */
export function pickRevisionTopics(profile = {}, recentAttempts = [], limit = 5, now = Date.now()) {
  const out = [];
  const seen = new Set();
  const pct = (a) => (a != null && Number.isFinite(Number(a)) ? Math.round(Number(a) * 100) : null);
  const add = (topic, reason, extra = {}) => {
    const t = String(topic || '').trim();
    const key = t.toLowerCase();
    if (!t || seen.has(key) || out.length >= limit || specificTopics([t]).length === 0) return;
    seen.add(key);
    out.push({ topic: t, reason, nextReviewAt: null, accuracyPct: null, ...extra });
  };
  const rows = Array.isArray(profile.topics) && profile.topics.length ? profile.topics : null;
  const due = rows
    ? rows.filter((r) => r.nextReviewAt && new Date(r.nextReviewAt).getTime() <= now + 24 * 60 * 60 * 1000).sort((a, b) => new Date(a.nextReviewAt) - new Date(b.nextReviewAt))
    : profile.dueReviews || [];
  const weak = rows
    ? rows.filter((r) => Number(r.accuracy) < 0.75 || Number(r.lastQuality) < 3).sort((a, b) => Number(a.accuracy) - Number(b.accuracy))
    : profile.weakTopics || [];
  for (const d of due) add(d.topic, 'due', { nextReviewAt: d.nextReviewAt ? new Date(d.nextReviewAt).toISOString() : null, accuracyPct: pct(d.accuracy) });
  for (const w of weak) add(w.topic, 'weak', { accuracyPct: pct(w.accuracy) });
  for (const a of recentAttempts) for (const t of specificTopics(a.topics || [])) add(t, 'recent_mistake');
  return out;
}

/** Flashcards for one topic, built only from what was retrieved: a lesson, a past mistake, a textbook passage. */
export function buildRevisionCards({ lesson = null, mistake = null, passage = null }) {
  const cards = [];
  if (lesson) {
    const idea = lessonIdea(lesson.content);
    if (idea) {
      cards.push({
        kind: 'recall',
        prompt: `${String(lesson.title || 'Your lesson').replace(/^Lesson:\s*/, '')}: what was the idea you were missing?`,
        code: '',
        answer: idea,
        origin: 'my_lesson',
        sourceTitle: String(lesson.title || 'Your lesson'),
        page: null,
      });
    }
  }
  if (mistake) {
    const meta = mistake.metadata || {};
    const words = (meta.bugTypes || []).map(bugWords).join(', ');
    const answer = String(meta.missingIdea || '').trim() || (words ? `It had ${words}.` : String(meta.headline || '').trim());
    if (meta.code && answer) {
      const when = mistake.createdAt ? ` (${new Date(mistake.createdAt).toISOString().slice(0, 10)})` : '';
      cards.push({
        kind: 'spot_the_bug',
        prompt: `Your code on "${meta.problemTitle || 'a problem'}"${when} was wrong. Can you spot why?`,
        code: codeExcerpt(meta.code, 18),
        answer: answer.slice(0, 700),
        origin: 'my_attempt',
        sourceTitle: `Attempt: ${meta.problemTitle || 'a problem'}`,
        page: null,
      });
    }
  }
  if (passage) {
    cards.push({
      kind: 'read',
      prompt: `Re-read: ${passage.heading || passage.title || 'textbook passage'}${passage.pageStart ? ` (p.${passage.pageStart})` : ''}`,
      code: '',
      answer: String(passage.content || '').replace(/\[Section:[^\]]*\]\s*/g, '').replace(/\s+/g, ' ').trim().slice(0, 600),
      origin: 'textbook',
      sourceTitle: String(passage.title || 'Textbook'),
      page: Number.isFinite(Number(passage.pageStart)) && passage.pageStart !== null ? Number(passage.pageStart) : null,
    });
  }
  return cards;
}
