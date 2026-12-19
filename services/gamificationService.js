import { query as pgQuery, queryRead as pgQueryRead, withTransaction } from '../db/pool.js';
import { resolveEffectivePlan } from '../config/plans.js';
import { ACTIVE_PLANS, readUsageSummary } from '../backend/middleware/entitlements.js';
import { governanceService } from './governanceService.js';
import { logger } from '../core/utils/logger.js';

export const XP_VALUES = Object.freeze({
  problem_solved_easy: 25,
  problem_solved_medium: 50,
  problem_solved_hard: 90,
  coach_completed: 20,
  quiz_completed: 15,
  submission_saved: 15,
  advisor_completed: 10,
  streak_bonus: 25,
});

export function xpForDifficulty(difficulty) {
  const d = String(difficulty || 'medium').toLowerCase();
  if (d === 'easy') return XP_VALUES.problem_solved_easy;
  if (d === 'hard') return XP_VALUES.problem_solved_hard;
  return XP_VALUES.problem_solved_medium;
}

/**
 * Computes next streak state from previous last_active_date (YYYY-MM-DD UTC).
 */
export function computeNextStreak({ lastActiveDate = null, currentStreak = 0, longestStreak = 0, todayIso = new Date().toISOString().slice(0, 10) } = {}) {
  const prev = lastActiveDate ? String(lastActiveDate).slice(0, 10) : null;
  if (prev === todayIso) {
    return {
      streakDays: Math.max(1, Number(currentStreak) || 1),
      longestStreak: Math.max(Number(longestStreak) || 0, Number(currentStreak) || 1),
      lastActiveDate: todayIso,
      incremented: false,
    };
  }
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  const prevMs = prev ? Date.parse(`${prev}T00:00:00Z`) : NaN;
  const diffDays = Number.isFinite(prevMs) ? Math.round((todayMs - prevMs) / (24 * 60 * 60 * 1000)) : 999;

  const nextStreak = diffDays === 1 ? (Number(currentStreak) || 0) + 1 : 1;
  return {
    streakDays: nextStreak,
    longestStreak: Math.max(Number(longestStreak) || 0, nextStreak),
    lastActiveDate: todayIso,
    incremented: true,
  };
}

function windowStartSql(windowKey) {
  if (windowKey === 'week') return `NOW() - INTERVAL '7 days'`;
  if (windowKey === 'month') return `NOW() - INTERVAL '30 days'`;
  return null;
}

function isUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ''));
}

export class GamificationService {
  constructor(deps = {}) {
    this.isMockDb = Boolean(deps.dbQuery);
    this.dbQuery = deps.dbQuery || pgQuery;
    this.dbReadQuery = deps.dbQuery || pgQueryRead;
    this.withTx = deps.withTransaction || (deps.dbQuery ? (fn) => fn({ query: deps.dbQuery }) : withTransaction);
    this.plans = deps.plans || ACTIVE_PLANS;
    this.governance = deps.governanceService || governanceService;
  }

  /**
   * Idempotently awards XP and updates daily streak inside one transaction.
   * Duplicate `eventKey` values silently no-op so users cannot farm XP by retrying requests.
   */
  async awardXp({ userId, eventKey, eventType, xp, companySlug = null, metadata = {} }) {
    if (!isUuid(userId) || !eventKey || !Number.isFinite(Number(xp)) || Number(xp) <= 0) {
      return { awarded: false, xpDelta: 0 };
    }
    const clampedXp = Math.min(500, Math.round(Number(xp)));
    const todayIso = new Date().toISOString().slice(0, 10);

    try {
      return await this.withTx(async (client) => {
        const ins = await client.query(
          `INSERT INTO user_xp_events (user_id, event_key, event_type, xp, company_slug, metadata)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           ON CONFLICT (event_key) DO NOTHING
           RETURNING id`,
          [userId, String(eventKey).slice(0, 160), eventType, clampedXp, companySlug || null, JSON.stringify(metadata || {})]
        );
        if (ins.rowCount === 0) {
          return { awarded: false, xpDelta: 0 };
        }

        const userRes = await client.query(
          `SELECT xp_total, streak_days, longest_streak, last_active_date::text AS last_active_date
           FROM users WHERE id = $1 FOR UPDATE`,
          [userId]
        );
        const row = userRes.rows[0];
        if (!row) return { awarded: false, xpDelta: 0 };

        const streak = computeNextStreak({
          lastActiveDate: row.last_active_date,
          currentStreak: row.streak_days,
          longestStreak: row.longest_streak,
          todayIso,
        });
        const newXpTotal = Number(row.xp_total || 0) + clampedXp;

        await client.query(
          `UPDATE users
           SET xp_total = $2,
               streak_days = $3,
               longest_streak = $4,
               last_active_date = $5::date,
               updated_at = NOW()
           WHERE id = $1`,
          [userId, newXpTotal, streak.streakDays, streak.longestStreak, streak.lastActiveDate]
        );

        // Transactional Outbox write inside the same SQL transaction (at-least-once async fan-out)
        if (!this.isMockDb) {
          await this.governance.enqueueOutboxEvent(
            {
              eventKey: `xp_awarded:${eventKey}`,
              eventType: 'xp_awarded',
              aggregateId: userId,
              payload: { userId, eventType, xpDelta: clampedXp, xpTotal: newXpTotal, companySlug: companySlug || null },
            },
            client
          );
        }

        return {
          awarded: true,
          xpDelta: clampedXp,
          xpTotal: newXpTotal,
          streakDays: streak.streakDays,
          longestStreak: streak.longestStreak,
        };
      });
    } catch (err) {
      logger.warn({ event: 'xp_award_failed', userId, eventKey, error: err.message });
      return { awarded: false, xpDelta: 0 };
    }
  }

  /**
   * Privacy-safe Global Leaderboard. NEVER selects or returns user emails.
   */
  async getLeaderboard({ userId = null, window = 'all', companySlug = '', limit = 50 } = {}) {
    const cleanWindow = ['all', 'month', 'week'].includes(window) ? window : 'all';
    const cleanLimit = Math.max(1, Math.min(100, Number(limit) || 50));
    const cleanCompany = String(companySlug || '').trim().toLowerCase() || null;
    const sinceExpr = windowStartSql(cleanWindow);

    let rows;
    if (sinceExpr || cleanCompany) {
      const filters = [];
      const params = [];
      if (sinceExpr) filters.push(`e.created_at >= ${sinceExpr}`);
      if (cleanCompany) {
        params.push(cleanCompany);
        filters.push(`e.company_slug = $${params.length}`);
      }
      const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
      params.push(cleanLimit);
      const res = await this.dbReadQuery(
        `WITH ranked AS (
           SELECT u.id,
                  COALESCE(NULLIF(u.display_handle, ''), u.name) AS handle,
                  u.role,
                  COALESCE(s.plan_tier, 'free') AS plan_tier,
                  u.streak_days,
                  u.target_company_slug,
                  COALESCE(SUM(e.xp), 0)::int AS score_xp,
                  COUNT(*) FILTER (WHERE e.event_type = 'problem_solved')::int AS solved_count,
                  RANK() OVER (ORDER BY COALESCE(SUM(e.xp), 0) DESC, u.streak_days DESC, u.created_at ASC)::int AS rank
           FROM users u
           LEFT JOIN subscriptions s ON s.user_id = u.id
           LEFT JOIN user_xp_events e ON e.user_id = u.id ${whereClause ? `AND ${filters.join(' AND ')}` : ''}
           WHERE u.is_active = TRUE AND u.show_on_leaderboard = TRUE AND u.role = 'user'
           GROUP BY u.id, handle, u.role, s.plan_tier, u.streak_days, u.target_company_slug, u.created_at
         )
         SELECT * FROM ranked ORDER BY rank ASC, handle ASC LIMIT $${params.length}`,
        params
      );
      rows = res.rows || [];
    } else {
      const res = await this.dbReadQuery(
        `SELECT u.id,
                COALESCE(NULLIF(u.display_handle, ''), u.name) AS handle,
                u.role,
                COALESCE(s.plan_tier, 'free') AS plan_tier,
                u.streak_days,
                u.target_company_slug,
                u.xp_total::int AS score_xp,
                (SELECT COUNT(DISTINCT problem_key)::int FROM user_company_progress p WHERE p.user_id = u.id AND p.status = 'solved') AS solved_count,
                RANK() OVER (ORDER BY u.xp_total DESC, u.streak_days DESC, u.created_at ASC)::int AS rank
         FROM users u
         LEFT JOIN subscriptions s ON s.user_id = u.id
         WHERE u.is_active = TRUE AND u.show_on_leaderboard = TRUE AND u.role = 'user'
         ORDER BY rank ASC, handle ASC
         LIMIT $1`,
        [cleanLimit]
      );
      rows = res.rows || [];
    }

    const entries = rows
      .filter((r) => r.role === 'user')
      .map((r) => {
        const isElite = r.plan_tier === 'elite';
        return {
          rank: Number(r.rank),
          handle: r.handle,
          isCurrentUser: Boolean(userId && r.id === userId),
          xp: Number(r.score_xp || 0),
          streakDays: Number(r.streak_days || 0),
          solvedCount: Number(r.solved_count || 0),
          targetCompanySlug: r.target_company_slug || null,
          badge: isElite ? 'elite' : null,
          verified: isElite,
        };
      });

    let myRank = entries.find((e) => e.isCurrentUser) || null;
    if (!myRank && isUuid(userId)) {
      const meRes = await this.dbReadQuery(
        `SELECT u.id,
                COALESCE(NULLIF(u.display_handle, ''), u.name) AS handle,
                u.show_on_leaderboard,
                u.role,
                COALESCE(s.plan_tier, 'free') AS plan_tier,
                u.xp_total::int AS xp,
                u.streak_days,
                (SELECT COUNT(*) + 1 FROM users u2
                 WHERE u2.is_active = TRUE AND u2.show_on_leaderboard = TRUE AND u2.role = 'user'
                   AND (u2.xp_total > u.xp_total OR (u2.xp_total = u.xp_total AND u2.streak_days > u.streak_days)))::int AS rank
         FROM users u
         LEFT JOIN subscriptions s ON s.user_id = u.id
         WHERE u.id = $1 LIMIT 1`,
        [userId]
      );
      const m = meRes.rows[0];
      if (m) {
        const isPrivileged = m.role === 'admin' || m.role === 'mentor';
        myRank = {
          rank: (!isPrivileged && m.show_on_leaderboard) ? Number(m.rank) : null,
          handle: m.handle,
          isCurrentUser: true,
          hidden: isPrivileged || !m.show_on_leaderboard,
          hiddenReason: isPrivileged ? 'Staff accounts (admin/mentor) are hidden from the public leaderboard.' : null,
          xp: Number(m.xp || 0),
          streakDays: Number(m.streak_days || 0),
          badge: isPrivileged ? m.role : (m.plan_tier === 'elite' ? 'elite' : null),
        };
      }
    }

    return { window: cleanWindow, companySlug: cleanCompany, entries, myRank };
  }

  async updatePreferences({ userId, role = 'user', displayHandle, showOnLeaderboard, targetCompanySlug }) {
    if (!isUuid(userId)) {
      throw Object.assign(new Error('Valid user account required.'), { statusCode: 400 });
    }
    const isPrivileged = role === 'admin' || role === 'mentor';
    const sets = [];
    const params = [userId];
    if (typeof displayHandle === 'string') {
      const clean = displayHandle.trim().replace(/[^a-zA-Z0-9_\- ]/g, '').slice(0, 32);
      if (clean.length < 2) {
        throw Object.assign(new Error('Display handle must be at least 2 characters.'), { statusCode: 400 });
      }
      params.push(clean);
      sets.push(`display_handle = $${params.length}`);
    }
    if (typeof showOnLeaderboard === 'boolean') {
      // RBAC: admins and mentors can never opt back into the public student leaderboard.
      params.push(isPrivileged ? false : showOnLeaderboard);
      sets.push(`show_on_leaderboard = $${params.length}`);
    }
    if (targetCompanySlug !== undefined) {
      params.push(targetCompanySlug ? String(targetCompanySlug).trim().toLowerCase() : null);
      sets.push(`target_company_slug = $${params.length}`);
    }
    if (sets.length === 0) {
      throw Object.assign(new Error('No preferences provided to update.'), { statusCode: 400 });
    }
    try {
      const res = await this.dbQuery(
        `UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1
         RETURNING id, name, display_handle AS "displayHandle", show_on_leaderboard AS "showOnLeaderboard",
                   target_company_slug AS "targetCompanySlug"`,
        params
      );
      return res.rows[0];
    } catch (err) {
      if (err?.code === '23505') {
        throw Object.assign(new Error('That display handle is already taken.'), { statusCode: 409 });
      }
      throw err;
    }
  }

  /**
   * Aggregates the authenticated Home Dashboard:
   * journey stats, live quota bars, topic mastery, 14-day activity chart,
   * company readiness cards, and top-5 leaderboard preview.
   */
  async getDashboardData({ user, learnerMemoryService }) {
    const planTier = resolveEffectivePlan(user, this.plans);
    const hasAdvanced = user?.role === 'admin' || Boolean(this.plans[planTier]?.entitlements?.analyticsAdvanced);

    const [usage, memory, solvedRes, companiesRes, activityRes, notesRes, leaderboard] = await Promise.all([
      readUsageSummary({ user, dbQuery: this.dbQuery, cfgPlans: this.plans }),
      learnerMemoryService ? learnerMemoryService.getLearnerProfile(user.id) : Promise.resolve({ topics: [], weakTopics: [], dueReviews: [], recurringBugs: [] }),
      isUuid(user.id)
        ? this.dbQuery(
            `SELECT COUNT(DISTINCT problem_key)::int AS solved_count,
                    COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress_count
             FROM user_company_progress WHERE user_id = $1 AND status = 'solved'`,
            [user.id]
          )
        : Promise.resolve({ rows: [{ solved_count: 0, in_progress_count: 0 }] }),
      this.dbQuery(
        `SELECT c.slug, c.name, c.tagline, c.accent_color AS "accentColor", c.min_plan AS "minPlan",
                COUNT(cq.problem_key)::int AS "totalQuestions",
                COUNT(p.problem_key) FILTER (WHERE p.status = 'solved')::int AS "solvedQuestions"
         FROM companies c
         LEFT JOIN company_questions cq ON cq.company_slug = c.slug
         LEFT JOIN user_company_progress p
           ON p.company_slug = c.slug AND p.problem_key = cq.problem_key AND p.user_id = $1
         GROUP BY c.slug, c.name, c.tagline, c.accent_color, c.min_plan, c.display_order
         ORDER BY c.display_order ASC
         LIMIT 8`,
        [isUuid(user.id) ? user.id : null]
      ),
      isUuid(user.id)
        ? this.dbQuery(
            `SELECT created_at::date::text AS day,
                    SUM(xp)::int AS xp,
                    COUNT(*)::int AS actions
             FROM user_xp_events
             WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '14 days'
             GROUP BY created_at::date
             ORDER BY day ASC`,
            [user.id]
          )
        : Promise.resolve({ rows: [] }),
      isUuid(user.id)
        ? this.dbQuery(
            `SELECT COUNT(*)::int AS note_count FROM documents
             WHERE owner_user_id = $1 AND visibility = 'private' AND is_deleted = FALSE AND doc_type NOT IN ('submission', 'attempt')`,
            [user.id]
          )
        : Promise.resolve({ rows: [{ note_count: 0 }] }),
      this.getLeaderboard({ userId: user.id, window: 'all', limit: 5 }),
    ]);

    const companyReadiness = (companiesRes.rows || []).map((c) => {
      const total = Number(c.totalQuestions || 0);
      const solved = Number(c.solvedQuestions || 0);
      return {
        ...c,
        totalQuestions: total,
        solvedQuestions: solved,
        readinessPct: total > 0 ? Math.round((solved / total) * 100) : 0,
      };
    });

    // Build contiguous 14-day sparkline series
    const actMap = new Map((activityRes.rows || []).map((r) => [String(r.day).slice(0, 10), { xp: Number(r.xp), actions: Number(r.actions) }]));
    const activity14d = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const entry = actMap.get(d) || { xp: 0, actions: 0 };
      activity14d.push({ day: d, label: d.slice(5), xp: entry.xp, actions: entry.actions });
    }

    const totalAttempts = (memory.topics || []).reduce((acc, t) => acc + Number(t.attempts || 0), 0);
    const totalSuccesses = (memory.topics || []).reduce((acc, t) => acc + Number(t.successes || 0), 0);
    const overallAccuracyPct = totalAttempts > 0 ? Math.round((totalSuccesses / totalAttempts) * 100) : 0;

    return {
      user: {
        id: user.id,
        name: user.name,
        displayHandle: user.displayHandle || user.name,
        role: user.role,
        planTier,
        xpTotal: Number(user.xpTotal || 0),
        streakDays: Number(user.streakDays || 0),
        longestStreak: Number(user.longestStreak || 0),
        targetCompanySlug: user.targetCompanySlug || null,
        rank: leaderboard.myRank?.rank || null,
      },
      summary: {
        problemsSolved: Number(solvedRes.rows[0]?.solved_count || 0),
        overallAccuracyPct,
        dueReviewsCount: (memory.dueReviews || []).length,
        privateNotesCount: Number(notesRes.rows[0]?.note_count || 0),
        privateNotesLimit: user.role === 'admin' ? null : usage.limits.maxPrivateNotes,
        hasAdvancedAnalytics: hasAdvanced,
      },
      usage,
      topicMastery: hasAdvanced
        ? (memory.topics || []).slice(0, 10).map((t) => ({
            topic: t.topic,
            accuracyPct: Math.round((Number(t.accuracy || 0)) * 100),
            attempts: Number(t.attempts || 0),
            due: Boolean(t.isDue || (t.nextReviewAt && Date.parse(t.nextReviewAt) <= Date.now())),
          }))
        : (memory.weakTopics || []).slice(0, 3).map((t) => ({
            topic: t.topic,
            accuracyPct: Math.round((Number(t.accuracy || 0)) * 100),
            attempts: Number(t.attempts || 0),
            due: true,
          })),
      weakTopics: (memory.weakTopics || []).slice(0, 4),
      dueReviews: (memory.dueReviews || []).slice(0, 5),
      recurringBugs: (memory.recurringBugs || []).slice(0, 4),
      activity14d,
      companyReadiness,
      leaderboardPreview: leaderboard.entries,
      recommendation: (() => {
        if ((memory.dueReviews || []).length > 0) {
          return {
            title: `Review due topic: ${memory.dueReviews[0].topic}`,
            reason: 'Keep your SM-2 retention sharp before it slips.',
            tab: 'revision',
            cta: 'Open Revise',
          };
        }
        const target = companyReadiness.find((c) => c.slug === user.targetCompanySlug) || companyReadiness[0];
        if (target) {
          return {
            title: `Continue ${target.name} prep (${target.readinessPct}% ready)`,
            reason: target.tagline,
            tab: 'prep',
            cta: 'Open Prep Hub',
          };
        }
        return {
          title: 'Solve a workspace problem',
          reason: 'Practice with Brief, Coach, and instant complexity analysis.',
          tab: 'workspace',
          cta: 'Open Workspace',
        };
      })(),
    };
  }
}

export const gamificationService = new GamificationService();
