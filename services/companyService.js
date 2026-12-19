import { query as pgQuery } from '../db/pool.js';
import { hasPlanAtLeast, resolveEffectivePlan } from '../config/plans.js';
import { ACTIVE_PLANS } from '../backend/middleware/entitlements.js';
import { gamificationService, xpForDifficulty } from './gamificationService.js';

function isUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ''));
}

export class CompanyService {
  constructor(deps = {}) {
    this.dbQuery = deps.dbQuery || pgQuery;
    this.plans = deps.plans || ACTIVE_PLANS;
    this.gamification = deps.gamificationService || gamificationService;
  }

  async listCompanies({ user } = {}) {
    const userPlan = resolveEffectivePlan(user, this.plans);
    const uid = isUuid(user?.id) ? user.id : null;

    const res = await this.dbQuery(
      `SELECT c.slug, c.name, c.tagline, c.accent_color AS "accentColor", c.min_plan AS "minPlan",
              c.display_order AS "displayOrder", c.interview_rounds AS "interviewRounds",
              c.topic_weights AS "topicWeights", c.focus_summary AS "focusSummary",
              c.time_complexity_bar AS "timeComplexityBar",
              COUNT(cq.problem_key)::int AS "totalQuestions",
              COUNT(p.problem_key) FILTER (WHERE p.status = 'solved')::int AS "solvedQuestions"
       FROM companies c
       LEFT JOIN company_questions cq ON cq.company_slug = c.slug
       LEFT JOIN user_company_progress p
         ON p.company_slug = c.slug AND p.problem_key = cq.problem_key AND p.user_id = $1
       GROUP BY c.id
       ORDER BY c.display_order ASC, c.name ASC`,
      [uid]
    );

    return (res.rows || []).map((row) => {
      const unlocked = hasPlanAtLeast(userPlan, row.minPlan);
      const total = Number(row.totalQuestions || 0);
      const solved = Number(row.solvedQuestions || 0);
      return {
        ...row,
        unlocked,
        totalQuestions: total,
        solvedQuestions: solved,
        readinessPct: total > 0 ? Math.round((solved / total) * 100) : 0,
      };
    });
  }

  async getCompanyDetail({ slug, user, roundType = '', difficulty = '' } = {}) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const userPlan = resolveEffectivePlan(user, this.plans);
    const uid = isUuid(user?.id) ? user.id : null;

    const cRes = await this.dbQuery(
      `SELECT slug, name, tagline, accent_color AS "accentColor", min_plan AS "minPlan",
              interview_rounds AS "interviewRounds", topic_weights AS "topicWeights",
              focus_summary AS "focusSummary", tips, time_complexity_bar AS "timeComplexityBar"
       FROM companies WHERE slug = $1 LIMIT 1`,
      [cleanSlug]
    );
    const company = cRes.rows[0];
    if (!company) {
      throw Object.assign(new Error(`Company track '${cleanSlug}' not found.`), { statusCode: 404 });
    }

    const unlockedCompany = hasPlanAtLeast(userPlan, company.minPlan);
    const params = [uid, cleanSlug];
    const filters = [`cq.company_slug = $2`];
    if (roundType) {
      params.push(String(roundType));
      filters.push(`cq.round_type = $${params.length}`);
    }
    if (difficulty) {
      params.push(String(difficulty).toLowerCase());
      filters.push(`dp.difficulty = $${params.length}`);
    }

    const qRes = await this.dbQuery(
      `SELECT cq.problem_key AS "problemKey", cq.round_type AS "roundType", cq.priority,
              cq.frequency_tier AS "frequencyTier", cq.min_plan AS "minPlan",
              cq.company_note AS "companyNote", cq.sort_order AS "sortOrder",
              dp.title, dp.difficulty, dp.rating, dp.topics, dp.source_url AS "sourceUrl",
              dp.source_platform AS "sourcePlatform",
              COALESCE(p.status, 'todo') AS status,
              COALESCE(p.confidence, 3) AS confidence,
              COALESCE(p.notes, '') AS notes,
              p.solved_at AS "solvedAt"
       FROM company_questions cq
       INNER JOIN dsa_problems dp ON dp.problem_key = cq.problem_key
       LEFT JOIN user_company_progress p
         ON p.company_slug = cq.company_slug AND p.problem_key = cq.problem_key AND p.user_id = $1
       WHERE ${filters.join(' AND ')}
       ORDER BY cq.sort_order ASC, dp.rating ASC NULLS LAST`,
      params
    );

    const questions = (qRes.rows || []).map((q) => {
      const qUnlocked = unlockedCompany && hasPlanAtLeast(userPlan, q.minPlan);
      return {
        problemKey: q.problemKey,
        title: q.title,
        difficulty: q.difficulty,
        rating: q.rating,
        topics: q.topics || [],
        roundType: q.roundType,
        priority: q.priority,
        frequencyTier: q.frequencyTier,
        minPlan: q.minPlan,
        unlocked: qUnlocked,
        companyNote: qUnlocked ? q.companyNote : `Upgrade to ${q.minPlan.toUpperCase()} to unlock full round notes & tracking.`,
        sourceUrl: qUnlocked ? q.sourceUrl : null,
        status: q.status,
        confidence: q.confidence,
        notes: qUnlocked ? q.notes : '',
        solvedAt: q.solvedAt,
      };
    });

    const total = questions.length;
    const solved = questions.filter((q) => q.status === 'solved').length;

    const csRes = await this.dbQuery(
      `SELECT slug, title, category, min_plan AS "minPlan", summary, read_minutes AS "readMinutes"
       FROM cheat_sheets
       WHERE company_slug = $1 OR category = 'checklist'
       ORDER BY category ASC, title ASC`,
      [cleanSlug]
    );
    const cheatSheets = (csRes.rows || []).map((cs) => ({
      ...cs,
      unlocked: hasPlanAtLeast(userPlan, cs.minPlan),
    }));

    return {
      company: {
        ...company,
        unlocked: unlockedCompany,
        totalQuestions: total,
        solvedQuestions: solved,
        readinessPct: total > 0 ? Math.round((solved / total) * 100) : 0,
      },
      questions,
      cheatSheets,
      userPlan,
    };
  }

  async updateQuestionProgress({ user, companySlug, problemKey, status = 'solved', confidence = 3, notes = '' }) {
    if (!isUuid(user?.id)) {
      throw Object.assign(new Error('Sign in with a personal account to track progress.'), { statusCode: 401 });
    }
    const cleanCompany = String(companySlug || '').trim().toLowerCase();
    const cleanProblem = String(problemKey || '').trim();
    const cleanStatus = ['todo', 'in_progress', 'solved'].includes(status) ? status : 'solved';
    const cleanConf = Math.max(1, Math.min(5, Math.round(Number(confidence) || 3)));

    const linkRes = await this.dbQuery(
      `SELECT cq.min_plan AS "qMinPlan", c.min_plan AS "cMinPlan", dp.difficulty
       FROM company_questions cq
       INNER JOIN companies c ON c.slug = cq.company_slug
       INNER JOIN dsa_problems dp ON dp.problem_key = cq.problem_key
       WHERE cq.company_slug = $1 AND cq.problem_key = $2
       LIMIT 1`,
      [cleanCompany, cleanProblem]
    );
    const meta = linkRes.rows[0];
    if (!meta) {
      throw Object.assign(new Error('Company question mapping not found.'), { statusCode: 404 });
    }
    const userPlan = resolveEffectivePlan(user, this.plans);
    const requiredPlan = hasPlanAtLeast(meta.cMinPlan, meta.qMinPlan) ? meta.cMinPlan : meta.qMinPlan;
    if (!hasPlanAtLeast(userPlan, requiredPlan)) {
      throw Object.assign(new Error(`This question requires the ${requiredPlan.toUpperCase()} plan.`), {
        statusCode: 403,
        code: 'UPGRADE_REQUIRED',
        currentPlan: userPlan,
        requiredPlan,
      });
    }

    const res = await this.dbQuery(
      `INSERT INTO user_company_progress (user_id, company_slug, problem_key, status, confidence, notes, solved_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $4 = 'solved' THEN NOW() ELSE NULL END, NOW())
       ON CONFLICT (user_id, company_slug, problem_key) DO UPDATE SET
         status = EXCLUDED.status,
         confidence = EXCLUDED.confidence,
         notes = EXCLUDED.notes,
         solved_at = CASE WHEN EXCLUDED.status = 'solved' THEN COALESCE(user_company_progress.solved_at, NOW()) ELSE NULL END,
         updated_at = NOW()
       RETURNING company_slug AS "companySlug", problem_key AS "problemKey", status, confidence, notes, solved_at AS "solvedAt"`,
      [user.id, cleanCompany, cleanProblem, cleanStatus, cleanConf, String(notes || '').slice(0, 1000)]
    );

    let xpAward = { awarded: false, xpDelta: 0 };
    if (cleanStatus === 'solved') {
      xpAward = await this.gamification.awardXp({
        userId: user.id,
        eventKey: `solve:${user.id}:${cleanProblem}`,
        eventType: 'problem_solved',
        xp: xpForDifficulty(meta.difficulty),
        companySlug: cleanCompany,
        metadata: { problemKey: cleanProblem, difficulty: meta.difficulty },
      });
    }

    return { progress: res.rows[0], xp: xpAward };
  }

  async listCheatSheets({ user, category = '', companySlug = '' } = {}) {
    const userPlan = resolveEffectivePlan(user, this.plans);
    const params = [];
    const clauses = [];
    if (category) {
      params.push(String(category));
      clauses.push(`category = $${params.length}`);
    }
    if (companySlug) {
      params.push(String(companySlug).toLowerCase());
      clauses.push(`company_slug = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await this.dbQuery(
      `SELECT slug, title, category, company_slug AS "companySlug", topics, min_plan AS "minPlan",
              summary, complexity_table AS "complexityTable", read_minutes AS "readMinutes"
       FROM cheat_sheets ${where}
       ORDER BY category ASC, min_plan ASC, title ASC`,
      params
    );
    return (res.rows || []).map((cs) => ({
      ...cs,
      unlocked: hasPlanAtLeast(userPlan, cs.minPlan),
      canDownload: Boolean(this.plans[userPlan]?.entitlements?.cheatSheetsDownload) && hasPlanAtLeast(userPlan, cs.minPlan),
    }));
  }

  async getCheatSheet({ slug, user, requireDownload = false } = {}) {
    const userPlan = resolveEffectivePlan(user, this.plans);
    const res = await this.dbQuery(
      `SELECT slug, title, category, company_slug AS "companySlug", topics, min_plan AS "minPlan",
              summary, content_md AS "contentMd", complexity_table AS "complexityTable", read_minutes AS "readMinutes"
       FROM cheat_sheets WHERE slug = $1 LIMIT 1`,
      [String(slug || '').trim().toLowerCase()]
    );
    const sheet = res.rows[0];
    if (!sheet) {
      throw Object.assign(new Error(`Cheat sheet '${slug}' not found.`), { statusCode: 404 });
    }
    if (!hasPlanAtLeast(userPlan, sheet.minPlan)) {
      throw Object.assign(new Error(`This cheat sheet requires the ${sheet.minPlan.toUpperCase()} plan.`), {
        statusCode: 403,
        code: 'UPGRADE_REQUIRED',
        currentPlan: userPlan,
        requiredPlan: sheet.minPlan,
      });
    }
    if (requireDownload && !this.plans[userPlan]?.entitlements?.cheatSheetsDownload && user?.role !== 'admin') {
      throw Object.assign(new Error('Downloading cheat sheets requires the Pro or Elite plan.'), {
        statusCode: 403,
        code: 'UPGRADE_REQUIRED',
        currentPlan: userPlan,
        requiredPlan: 'pro',
      });
    }
    return {
      ...sheet,
      unlocked: true,
      canDownload: Boolean(this.plans[userPlan]?.entitlements?.cheatSheetsDownload) || user?.role === 'admin',
    };
  }
}

export const companyService = new CompanyService();
