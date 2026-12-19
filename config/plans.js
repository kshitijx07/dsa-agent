/**
 * Single source of truth for Subscription Tiers, Quotas, Model Routing & Feature Entitlements.
 * Imported by:
 *   - backend/middleware/entitlements.js (RBAC + quota enforcement)
 *   - services/billingService.js (checkout & subscription state)
 *   - services/dsaService.js (model tiering, input size & cache scope)
 *   - core/toolRegistry.js (MCP tool plan gating)
 *   - GET /api/v1/plans (frontend pricing matrix)
 */

export const PLAN_ORDER = Object.freeze(['free', 'pro', 'elite']);
export const VALID_ROLES = Object.freeze(['user', 'mentor', 'admin']);

export const BILLING_CYCLES = Object.freeze(['monthly', 'annual']);

export function buildPlans(cfg = {}) {
  const stdModel = cfg.geminiModel || 'gemini-2.5-flash';
  const fallbackModel = cfg.geminiFallbackModel || 'gemini-3-flash-preview';
  const eliteModel = cfg.geminiEliteModel || 'gemini-2.5-pro';
  const proModel = cfg.geminiProModel || stdModel;

  return Object.freeze({
    free: Object.freeze({
      id: 'free',
      name: 'Free',
      tagline: 'Core DSA study assistant with textbook RAG & starter workspace.',
      badge: 'Base',
      priceMonthlyCents: 0,
      priceAnnualCents: 0,
      currency: 'USD',
      popular: false,
      model: Object.freeze({
        label: 'Gemini Flash (Standard)',
        primary: stdModel,
        fallback: fallbackModel,
        thinkingLevel: 'MINIMAL',
        maxOutputTokens: 900,
        maxTokenBudget: 4000,
      }),
      limits: Object.freeze({
        rateLimitPerMinute: 120,
        chat_messages: 15, // per day
        vision_images: 2, // per day
        coach_runs: 2, // per day
        brief_runs: 5, // per day
        sandbox_runs: 10, // per day
        advisor_runs: 1, // per day (summary preview)
        github_syncs: 0, // per week (locked on Free)
        maxPrivateNotes: 3,
        maxMessageChars: 1500,
        maxImageBytes: 1 * 1024 * 1024, // 1 MB
        maxCompanies: 2,
        maxQuestionsPerCompany: 2,
        maxAdvisorDays: 0, // preview summary only
      }),
      entitlements: Object.freeze({
        companyQuestionsBasic: true,
        companyQuestionsFull: false,
        cheatSheetsView: true,
        cheatSheetsDownload: false,
        cheatSheetsCompany: false,
        githubSync: false,
        advisorFullPlan: false,
        advisorEliteRoadmap: false,
        analyticsAdvanced: false,
        leaderboardCompanyFilter: false,
        priorityFallback: false,
        verifiedBadge: false,
      }),
      highlights: Object.freeze([
        '120 API requests / min rate limit',
        '15 AI chats / day (up to 1,500 chars)',
        '2 image uploads / day (max 1 MB)',
        'Standard Flash model (900 max output tokens)',
        '2 Coach runs & 5 Problem Briefs / day',
        '3 private study notes',
        'Preview 2 companies & 2 starter cheat sheets',
      ]),
    }),

    pro: Object.freeze({
      id: 'pro',
      name: 'Pro',
      tagline: 'Full interview prep with deeper AI, 4 company tracks, cheat sheets & analytics.',
      badge: 'Most Popular',
      priceMonthlyCents: 1200, // $12/mo
      priceAnnualCents: 11500, // $115/yr (~20% off)
      currency: 'USD',
      popular: true,
      model: Object.freeze({
        label: 'Gemini Flash (Plus Thinking)',
        primary: proModel,
        fallback: fallbackModel,
        thinkingLevel: 'LOW',
        maxOutputTokens: 2200,
        maxTokenBudget: 12000,
      }),
      limits: Object.freeze({
        rateLimitPerMinute: 300,
        chat_messages: 150, // per day
        vision_images: 25, // per day
        coach_runs: 25, // per day
        brief_runs: 50, // per day
        sandbox_runs: 100, // per day
        advisor_runs: 10, // per day
        github_syncs: 5, // per week
        maxPrivateNotes: 30,
        maxMessageChars: 8000,
        maxImageBytes: 3 * 1024 * 1024, // 3 MB
        maxCompanies: 4,
        maxQuestionsPerCompany: 50,
        maxAdvisorDays: 7,
      }),
      entitlements: Object.freeze({
        companyQuestionsBasic: true,
        companyQuestionsFull: true,
        cheatSheetsView: true,
        cheatSheetsDownload: true,
        cheatSheetsCompany: false,
        githubSync: true,
        advisorFullPlan: true,
        advisorEliteRoadmap: false,
        analyticsAdvanced: true,
        leaderboardCompanyFilter: true,
        priorityFallback: true,
        verifiedBadge: false,
      }),
      highlights: Object.freeze([
        '300 API requests / min rate limit (2.5x Free)',
        '150 AI chats / day (up to 8,000 chars)',
        '25 image uploads / day (max 3 MB)',
        'Plus model with expanded reasoning (2,200 output tokens)',
        '25 Coach runs, 50 Briefs & 100 validations / day',
        '30 private notes + 5 GitHub repo syncs / week',
        'Top 4 company tracks + downloadable pattern cheat sheets',
        'Personalized 7-day Company Advisor Agent plans',
        'Topic mastery analytics & company leaderboard filter',
      ]),
    }),

    elite: Object.freeze({
      id: 'elite',
      name: 'Elite',
      tagline: 'Flagship reasoning model, all 8 companies, 30-day roadmaps & company cheat sheets.',
      badge: 'Flagship',
      priceMonthlyCents: 2900, // $29/mo
      priceAnnualCents: 27800, // $278/yr (~20% off)
      currency: 'USD',
      popular: false,
      model: Object.freeze({
        label: 'Gemini Pro (Flagship Reasoning)',
        primary: eliteModel,
        fallback: proModel,
        thinkingLevel: 'MEDIUM',
        maxOutputTokens: 4500,
        maxTokenBudget: 28000,
      }),
      limits: Object.freeze({
        rateLimitPerMinute: 600,
        chat_messages: 1000, // per day fair-use cap
        vision_images: 100, // per day
        coach_runs: 100, // per day
        brief_runs: 200, // per day
        sandbox_runs: 300, // per day
        advisor_runs: 50, // per day
        github_syncs: 25, // per week
        maxPrivateNotes: 200,
        maxMessageChars: 24000,
        maxImageBytes: 4 * 1024 * 1024, // 4 MB
        maxCompanies: 8,
        maxQuestionsPerCompany: 500,
        maxAdvisorDays: 30,
      }),
      entitlements: Object.freeze({
        companyQuestionsBasic: true,
        companyQuestionsFull: true,
        cheatSheetsView: true,
        cheatSheetsDownload: true,
        cheatSheetsCompany: true,
        githubSync: true,
        advisorFullPlan: true,
        advisorEliteRoadmap: true,
        analyticsAdvanced: true,
        leaderboardCompanyFilter: true,
        priorityFallback: true,
        verifiedBadge: true,
      }),
      highlights: Object.freeze([
        '600 API requests / min rate limit (5x Free)',
        '1,000 AI chats / day (up to 24,000 chars)',
        '100 image uploads / day (max 4 MB)',
        'Flagship Pro model with deep reasoning (4,500 output tokens)',
        '100 Coach runs, 200 Briefs & 300 validations / day',
        '200 private notes + 25 GitHub repo syncs / week',
        'All 8 company tracks + company-specific cheat sheets',
        '30-day multi-round Advisor roadmaps & mock drills',
        'Verified Elite badge on Global Leaderboard',
      ]),
    }),
  });
}

export const PLANS = buildPlans();

export function normalizePlanTier(raw) {
  const s = String(raw || 'free').trim().toLowerCase();
  return PLAN_ORDER.includes(s) ? s : 'free';
}

export function planRank(tier) {
  const idx = PLAN_ORDER.indexOf(normalizePlanTier(tier));
  return idx >= 0 ? idx : 0;
}

export function hasPlanAtLeast(userPlan, requiredPlan = 'free') {
  return planRank(userPlan) >= planRank(requiredPlan);
}

/**
 * Resolves effective plan tier taking RBAC role, subscription status, and expiry timestamp into account.
 * - admin & mentor automatically enjoy 'elite' study entitlements.
 * - canceled / expired / past_due subscriptions OR rows whose currentPeriodEnd <= now fall back to 'free'.
 */
export function resolveEffectivePlan(user, cfgPlans = PLANS, now = new Date()) {
  if (!user) return 'free';
  if (user.role === 'admin' || user.role === 'mentor') return 'elite';
  const status = String(user.planStatus || 'active').toLowerCase();
  if (status === 'canceled' || status === 'expired' || status === 'past_due') return 'free';
  const rawTier = normalizePlanTier(user.planTier || 'free');
  if (rawTier !== 'free' && user.currentPeriodEnd) {
    const endMs = new Date(user.currentPeriodEnd).getTime();
    if (Number.isFinite(endMs) && endMs <= now.getTime()) {
      return 'free';
    }
  }
  return cfgPlans[rawTier] ? rawTier : 'free';
}

export function getPlanConfig(tier, cfgPlans = PLANS) {
  return cfgPlans[normalizePlanTier(tier)] || cfgPlans.free;
}

export function nextPlanFor(currentTier) {
  const idx = planRank(currentTier);
  return idx < PLAN_ORDER.length - 1 ? PLAN_ORDER[idx + 1] : null;
}

export function requiredPlanForEntitlement(entitlementKey, cfgPlans = PLANS) {
  for (const tier of PLAN_ORDER) {
    if (cfgPlans[tier]?.entitlements?.[entitlementKey]) return tier;
  }
  return 'elite';
}

export function userHasEntitlement(user, entitlementKey, cfgPlans = PLANS) {
  if (user?.role === 'admin') return true;
  const plan = getPlanConfig(resolveEffectivePlan(user, cfgPlans), cfgPlans);
  return Boolean(plan.entitlements?.[entitlementKey]);
}

export function priceCentsFor(tier, cycle = 'monthly', cfgPlans = PLANS) {
  const plan = getPlanConfig(tier, cfgPlans);
  return cycle === 'annual' ? plan.priceAnnualCents : plan.priceMonthlyCents;
}

export function listPublicPlans(cfgPlans = PLANS) {
  return PLAN_ORDER.map((id) => {
    const p = cfgPlans[id];
    return {
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      badge: p.badge,
      popular: p.popular,
      currency: p.currency,
      priceMonthlyCents: p.priceMonthlyCents,
      priceAnnualCents: p.priceAnnualCents,
      model: {
        label: p.model.label,
        thinkingLevel: p.model.thinkingLevel,
        maxOutputTokens: p.model.maxOutputTokens,
        maxTokenBudget: p.model.maxTokenBudget,
      },
      limits: { ...p.limits },
      entitlements: { ...p.entitlements },
      highlights: [...p.highlights],
    };
  });
}

export const METRIC_LABELS = Object.freeze({
  chat_messages: 'Daily AI chats',
  vision_images: 'Daily image uploads',
  coach_runs: 'Daily Coach reviews',
  brief_runs: 'Daily Problem Briefs',
  sandbox_runs: 'Daily sandbox validations',
  advisor_runs: 'Daily Company Advisor runs',
  github_syncs: 'Weekly GitHub repo syncs',
});

export const WEEKLY_METRICS = new Set(['github_syncs']);

export function usagePeriodKey(metric, now = new Date()) {
  if (WEEKLY_METRICS.has(metric)) {
    // ISO Monday-anchored week date (YYYY-MM-DD of Monday UTC)
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - (day - 1));
    return d.toISOString().slice(0, 10);
  }
  return now.toISOString().slice(0, 10);
}

export function usageResetAtIso(metric, now = new Date()) {
  if (WEEKLY_METRICS.has(metric)) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + (8 - day));
    return d.toISOString();
  }
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}
