import { query as pgQuery } from '../db/pool.js';
import { logger } from '../core/utils/logger.js';
import { BoundedMap } from '../core/utils/boundedMap.js';

const BUG_CLASS_RULES = [
  { key: 'integer_overflow', regex: /(overflow|32-bit|int_max|2\^31|long long|mid\s*=\s*\(l\s*\+\s*r\))/i },
  { key: 'off_by_one', regex: /(off[- ]by[- ]one|index out of (range|bounds)|<=\s*n\b|boundary|fencepost)/i },
  { key: 'one_based_indexing', regex: /(1-based|one-based|zero-indexed|0-based)/i },
  { key: 'unvisited_cycles', regex: /(cycle|infinite loop|visited set|already visited|self-loop|revisit)/i },
  { key: 'missing_base_case', regex: /(base case|empty (array|tree|string|input)|null|nullptr|None|stack overflow|recursion depth)/i },
  { key: 'tle_bruteforce', regex: /(time limit|tle|o\(n\^2\)|nested loop|exponential|2\^n|redundant recomputation)/i },
  { key: 'state_mutation', regex: /(mutat|in-place|aliased reference|shared state|shallow copy)/i },
];

export function classifyBugPatterns(logicalBugs = [], code = '', extraNotes = []) {
  const haystack = [
    ...(Array.isArray(logicalBugs) ? logicalBugs : []),
    ...(Array.isArray(extraNotes) ? extraNotes : []),
    String(code || ''),
  ].join('\n');

  const detected = new Set();
  for (const rule of BUG_CLASS_RULES) {
    if (rule.regex.test(haystack)) {
      detected.add(rule.key);
    }
  }
  return Array.from(detected);
}

/**
 * SuperMemo SM-2 spaced repetition calculation.
 * quality: 0..5 (0-2 = lapsed/weak review, 3 = hard pass, 4 = good, 5 = effortless mastery)
 */
export function computeNextSpacedReview({ easeFactor = 2.5, intervalDays = 1, repetitions = 0, quality = 3, now = new Date() } = {}) {
  const q = Math.max(0, Math.min(5, Math.round(Number(quality) || 0)));
  let nextRep = Number(repetitions) || 0;
  let nextInterval = Number(intervalDays) || 1;
  let ef = Number(easeFactor) || 2.5;

  if (q < 3) {
    nextRep = 0;
    nextInterval = 1;
  } else {
    if (nextRep === 0) nextInterval = 1;
    else if (nextRep === 1) nextInterval = 6;
    else nextInterval = Math.max(1, Math.round(nextInterval * ef));
    nextRep += 1;
  }

  ef = Math.max(1.3, Number((ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(3)));
  const nextReviewAt = new Date(now.getTime() + nextInterval * 24 * 60 * 60 * 1000);

  return {
    easeFactor: ef,
    intervalDays: nextInterval,
    repetitions: nextRep,
    lastQuality: q,
    nextReviewAt: nextReviewAt.toISOString(),
  };
}

export class LearnerMemoryService {
  constructor(dbQuery = pgQuery) {
    this.dbQuery = dbQuery;
    this.memoryByUser = new BoundedMap({ maxEntries: 1000 }); // userId -> topics (offline fallback only)
  }

  _normalizeTopic(topic) {
    return String(topic || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s/-]/g, '')
      .slice(0, 60);
  }

  _getMemoryBucket(userId) {
    if (!this.memoryByUser.has(userId)) {
      this.memoryByUser.set(userId, new BoundedMap({ maxEntries: 200 }));
    }
    return this.memoryByUser.get(userId);
  }

  async recordInteraction({
    userId,
    topics = [],
    solved = true,
    bugClasses = [],
    quality = null,
  }) {
    if (!userId || userId === 'anonymous') return [];
    const normalizedTopics = Array.from(
      new Set((topics || []).map((t) => this._normalizeTopic(t)).filter(Boolean))
    ).slice(0, 4);

    if (normalizedTopics.length === 0) return [];

    const effectiveQuality =
      quality !== null && quality !== undefined
        ? Math.max(0, Math.min(5, Number(quality)))
        : solved && bugClasses.length === 0
          ? 4
          : bugClasses.length > 0
            ? 2
            : 3;

    const updated = [];
    const bucket = this._getMemoryBucket(userId);

    for (const topic of normalizedTopics) {
      const prevMem = bucket.get(topic) || {
        userId,
        topic,
        attempts: 0,
        successes: 0,
        accuracy: 0,
        recurringBugs: [],
        bugCounts: {},
        easeFactor: 2.5,
        intervalDays: 1,
        repetitions: 0,
        lastQuality: 3,
      };

      const nextAttempts = prevMem.attempts + 1;
      const nextSuccesses = prevMem.successes + (solved && bugClasses.length === 0 ? 1 : 0);
      const nextAccuracy = Number((nextSuccesses / nextAttempts).toFixed(3));
      const bugCounts = { ...(prevMem.bugCounts || {}) };
      for (const b of bugClasses) {
        bugCounts[b] = (bugCounts[b] || 0) + 1;
      }
      const recurringBugs = Object.entries(bugCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k]) => k);

      const sm2 = computeNextSpacedReview({
        easeFactor: prevMem.easeFactor,
        intervalDays: prevMem.intervalDays,
        repetitions: prevMem.repetitions,
        quality: effectiveQuality,
      });

      const nextRow = {
        userId,
        topic,
        attempts: nextAttempts,
        successes: nextSuccesses,
        accuracy: nextAccuracy,
        recurringBugs,
        bugCounts,
        easeFactor: sm2.easeFactor,
        intervalDays: sm2.intervalDays,
        repetitions: sm2.repetitions,
        lastQuality: sm2.lastQuality,
        nextReviewAt: sm2.nextReviewAt,
        lastPracticedAt: new Date().toISOString(),
      };
      bucket.set(topic, nextRow);
      updated.push(nextRow);

      try {
        await this.dbQuery(
          `INSERT INTO learner_topic_memory (
             user_id, topic, attempts, successes, accuracy, recurring_bugs, bug_counts,
             ease_factor, interval_days, repetitions, last_quality, next_review_at, last_practiced_at
           )
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12::timestamptz, NOW())
           ON CONFLICT (user_id, topic) DO UPDATE SET
             attempts = learner_topic_memory.attempts + 1,
             successes = learner_topic_memory.successes + $13,
             accuracy = ROUND(((learner_topic_memory.successes + $13)::numeric / (learner_topic_memory.attempts + 1)), 3)::float,
             recurring_bugs = EXCLUDED.recurring_bugs,
             bug_counts = EXCLUDED.bug_counts,
             ease_factor = EXCLUDED.ease_factor,
             interval_days = EXCLUDED.interval_days,
             repetitions = EXCLUDED.repetitions,
             last_quality = EXCLUDED.last_quality,
             next_review_at = EXCLUDED.next_review_at,
             last_practiced_at = NOW(),
             updated_at = NOW()`,
          [
            userId,
            topic,
            nextAttempts,
            nextSuccesses,
            nextAccuracy,
            JSON.stringify(recurringBugs),
            JSON.stringify(bugCounts),
            sm2.easeFactor,
            sm2.intervalDays,
            sm2.repetitions,
            sm2.lastQuality,
            sm2.nextReviewAt,
            solved && bugClasses.length === 0 ? 1 : 0,
          ]
        );
      } catch {
        // Non-fatal in unit tests / offline DB mode; memory map still updated
      }
    }

    return updated;
  }

  async submitSpacedReview({ userId, topic, quality = 4 }) {
    if (!userId || userId === 'anonymous') {
      throw Object.assign(new Error('Authentication required for spaced repetition.'), { statusCode: 401 });
    }
    const cleanTopic = this._normalizeTopic(topic);
    if (!cleanTopic) {
      throw Object.assign(new Error('Valid topic is required.'), { statusCode: 400 });
    }

    const q = Math.max(0, Math.min(5, Math.round(Number(quality) || 0)));
    const rows = await this.recordInteraction({
      userId,
      topics: [cleanTopic],
      solved: q >= 3,
      bugClasses: [],
      quality: q,
    });
    return rows[0] || null;
  }

  async getLearnerProfile(userId) {
    if (!userId || userId === 'anonymous') {
      return {
        userId: 'anonymous',
        topics: [],
        weakTopics: [],
        dueReviews: [],
        recurringBugs: [],
        summaryText: '',
      };
    }

    let rows = [];
    try {
      const res = await this.dbQuery(
        `SELECT
           topic,
           attempts,
           successes,
           accuracy,
           recurring_bugs AS "recurringBugs",
           bug_counts AS "bugCounts",
           ease_factor AS "easeFactor",
           interval_days AS "intervalDays",
           repetitions,
           last_quality AS "lastQuality",
           next_review_at AS "nextReviewAt",
           last_practiced_at AS "lastPracticedAt"
         FROM learner_topic_memory
         WHERE user_id = $1
         ORDER BY accuracy ASC, next_review_at ASC
         LIMIT 25`,
        [userId]
      );
      rows = res.rows || [];
    } catch (err) {
      logger.warn({ event: 'learner_profile_db_fallback', userId, error: err.message });
    }

    if (rows.length === 0) {
      const bucket = this._getMemoryBucket(userId);
      rows = Array.from(bucket.values());
    }

    const nowMs = Date.now();
    const bugTotals = {};
    for (const r of rows) {
      for (const [bug, cnt] of Object.entries(r.bugCounts || {})) {
        bugTotals[bug] = (bugTotals[bug] || 0) + Number(cnt || 0);
      }
    }

    const recurringBugs = Object.entries(bugTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([bug, count]) => ({ bug, count }));

    const weakTopics = rows
      .filter((r) => Number(r.accuracy) < 0.75 || Number(r.lastQuality) < 3)
      .sort((a, b) => Number(a.accuracy) - Number(b.accuracy))
      .slice(0, 4);

    const dueReviews = rows
      .filter((r) => new Date(r.nextReviewAt).getTime() <= nowMs + 24 * 60 * 60 * 1000)
      .sort((a, b) => new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime())
      .slice(0, 5);

    const summaryParts = [];
    if (weakTopics.length > 0) {
      summaryParts.push(
        `Weak topics: ${weakTopics.map((w) => `${w.topic} (${Math.round(Number(w.accuracy) * 100)}% acc)`).join(', ')}`
      );
    }
    if (recurringBugs.length > 0) {
      summaryParts.push(
        `Recurring pitfalls to proactively check: ${recurringBugs.map((b) => `${b.bug} (x${b.count})`).join(', ')}`
      );
    }
    if (dueReviews.length > 0) {
      summaryParts.push(
        `Spaced-repetition due: ${dueReviews.map((d) => d.topic).join(', ')}`
      );
    }

    return {
      userId,
      topics: rows,
      weakTopics,
      dueReviews,
      recurringBugs,
      summaryText: summaryParts.join(' | '),
    };
  }
}

export const learnerMemoryService = new LearnerMemoryService();
