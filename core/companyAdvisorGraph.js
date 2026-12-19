import { Annotation, StateGraph, START, END } from '@langchain/langgraph';
import { z } from 'zod';
import config from '../config/index.js';
import { resolveEffectivePlan, getPlanConfig } from '../config/plans.js';
import { ACTIVE_PLANS } from '../backend/middleware/entitlements.js';
import { callTool as registryCallTool } from './toolRegistry.js';
import { defaultLlmHarness, withTimeout } from '../prompts/llmHarness.js';
import { wrapUntrustedBlock } from '../prompts/contextBuilder.js';
import { evaluateInputGuardrail, scrubSensitiveOutput } from '../prompts/guardrails.js';
import { logger } from './utils/logger.js';

/**
 * Company-Specific Preparation Guide Agent (LangGraph StateGraph):
 *
 *   guard -> loadCompany -> inspectLearner -> retrieveKnowledge -> buildPlan -> verifyGrounding -> writeGuide
 *
 * Tier-aware depth (server-enforced from planConfig, never from client input):
 *   - free:  preview summary + top 2 starter questions (0 custom roadmap days)
 *   - pro:   personalized 7-day plan weighted by weak topics + cheat sheets
 *   - elite: flagship reasoning model, 30-day multi-round roadmap + mock drill prompts
 *
 * Strict harness rules:
 *   1. Company profiles, round names, and question lists come ONLY from PostgreSQL.
 *   2. Learner strengths, weak topics, and recurring bugs come ONLY from real tool calls.
 *   3. Citations are checked against actually retrieved passages; bogus citations are stripped.
 *   4. A failing tool is recorded in the trail without crashing the guide.
 */

export const CompanyGuideSchema = z.object({
  blocked: z.string().nullable(),
  planTier: z.enum(['free', 'pro', 'elite']),
  modelLabel: z.string(),
  company: z.object({
    slug: z.string(),
    name: z.string(),
    tagline: z.string(),
    readinessPct: z.number(),
    solvedQuestions: z.number(),
    totalQuestions: z.number(),
    interviewRounds: z.array(z.string()),
    timeComplexityBar: z.string(),
  }).nullable(),
  headline: z.string(),
  focusAdvice: z.string(),
  roadmapDays: z.array(z.object({
    dayLabel: z.string(),
    focus: z.string(),
    problemKeys: z.array(z.string()),
    action: z.string(),
    citationId: z.string().nullable(),
  })),
  recommendedQuestions: z.array(z.object({
    problemKey: z.string(),
    title: z.string(),
    difficulty: z.string(),
    roundType: z.string(),
    priority: z.string(),
    reason: z.string(),
  })),
  recommendedCheatSheets: z.array(z.object({
    slug: z.string(),
    title: z.string(),
    category: z.string(),
    unlocked: z.boolean(),
  })),
  mockDrillPrompts: z.array(z.string()),
  weakTopicAlerts: z.array(z.object({
    topic: z.string(),
    accuracyPct: z.number(),
  })),
  sources: z.array(z.object({
    citationId: z.string(),
    title: z.string(),
    snippet: z.string(),
  })),
  narrativeBy: z.enum(['model', 'rules']),
  upgradeHint: z.string().nullable(),
});

const GuideNarrativeSchema = z.object({
  headline: z.string().min(1).max(160),
  focusAdvice: z.string().min(1).max(900),
  days: z.array(z.object({
    dayLabel: z.string().min(1).max(40),
    focus: z.string().min(1).max(120),
    action: z.string().min(1).max(320),
    problemKeys: z.array(z.string()).max(3).optional().default([]),
    sourceId: z.string().max(200).nullish().transform((v) => v || ''),
  })).max(10).optional().default([]),
  mockDrillPrompts: z.array(z.string().max(260)).max(4).optional().default([]),
});

const last = (init) => Annotation({ reducer: (_p, n) => n, default: () => init });
const AdvisorState = Annotation.Root({
  user: last(null),
  userId: last('anonymous'),
  planTier: last('free'),
  companySlug: last('google'),
  goal: last(''),
  daysAvailable: last(7),
  traceId: last(''),
  blocked: last(null),
  companyDetail: last(null),
  learnerProfile: last({ weakTopics: [], dueReviews: [], recurringBugs: [], summaryText: '' }),
  pastSolutions: last([]),
  knowledgeMatches: last([]),
  draftPlan: last([]),
  guide: last(null),
  trail: Annotation({ reducer: (p, n) => [...p, ...n], default: () => [] }),
});

function pickRecommendedQuestions(companyDetail, weakTopicNames) {
  const qs = companyDetail?.questions || [];
  const weakSet = new Set(weakTopicNames.map((t) => String(t).toLowerCase()));
  const unsolved = qs.filter((q) => q.status !== 'solved' && q.unlocked);
  const scored = unsolved.map((q) => {
    const topicHit = (q.topics || []).some((t) => weakSet.has(String(t).toLowerCase()));
    const prioScore = q.priority === 'must_do' ? 3 : q.priority === 'high' ? 2 : 1;
    return { q, score: prioScore + (topicHit ? 2 : 0), topicHit };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6).map(({ q, topicHit }) => ({
    problemKey: q.problemKey,
    title: q.title,
    difficulty: q.difficulty,
    roundType: q.roundType,
    priority: q.priority,
    reason: topicHit
      ? `Targets one of your weak topics (${(q.topics || []).join(', ')})`
      : `${q.priority.replace('_', ' ')} for ${companyDetail.company.name} ${q.roundType.replace('_', ' ')}`,
  }));
}

function buildRuleRoadmap(companyDetail, recommended, planCfg) {
  const companyName = companyDetail?.company?.name || 'Company';
  const maxDays = planCfg.limits.maxAdvisorDays || 0;
  if (maxDays <= 0) return [];
  const rounds = companyDetail?.company?.interview_rounds || companyDetail?.company?.interviewRounds || [];

  if (maxDays <= 7) {
    const chunks = [];
    for (let i = 0; i < Math.min(7, Math.max(3, recommended.length + 1)); i++) {
      const q = recommended[i % Math.max(1, recommended.length)];
      chunks.push({
        dayLabel: `Day ${i + 1}`,
        focus: i === Math.min(6, recommended.length) ? 'Timed Mock & Complexity Review' : (q ? `${q.roundType.replace('_', ' ')} — ${q.title}` : 'Core Pattern Drills'),
        problemKeys: q ? [q.problemKey] : [],
        action: i === Math.min(6, recommended.length)
          ? `Review your ${companyName} mistakes with Coach Me and dry-run Big-O complexity proofs.`
          : (q ? `Run Problem Brief first, solve ${q.title} timed (30m), then check edge cases.` : `Drill ${companyName}'s highest-weight topics.`),
        citationId: null,
      });
    }
    return chunks;
  }

  // Elite 30-day multi-round roadmap grouped into milestone blocks
  const phases = [
    { dayLabel: 'Days 1–5', focus: 'Core Pattern Foundations & Warm-Up', slice: recommended.slice(0, 2) },
    { dayLabel: 'Days 6–12', focus: rounds[0] || 'Online Assessment & Speed', slice: recommended.slice(1, 3) },
    { dayLabel: 'Days 13–20', focus: rounds[1] || 'Deep Onsite DSA (Graphs / DP)', slice: recommended.slice(2, 4) },
    { dayLabel: 'Days 21–26', focus: rounds[2] || 'Hard Optimization & Edge Cases', slice: recommended.slice(4, 6) },
    { dayLabel: 'Days 27–30', focus: 'Full Timed Mocks & Cheat-Sheet Revision', slice: recommended.slice(0, 2) },
  ];
  return phases.map((ph) => ({
    dayLabel: ph.dayLabel,
    focus: ph.focus,
    problemKeys: ph.slice.map((q) => q.problemKey),
    action: ph.slice.length
      ? `Solve ${ph.slice.map((q) => q.title).join(' & ')}; pair with ${companyName} cheat sheet and Coach Me review.`
      : `Run two 45-minute mock rounds covering ${companyName}'s top weighted topics and review due SM-2 cards.`,
    citationId: null,
  }));
}

export function createCompanyAdvisorGraph(deps = {}) {
  const llm = deps.llmHarness || defaultLlmHarness;
  const callTool = deps.callTool || registryCallTool;
  const companySvc = deps.companyService;
  const plans = deps.plans || ACTIVE_PLANS;
  const onEvent = deps.onEvent || null;
  const llmTimeoutMs = deps.llmTimeoutMs || config.llmTimeoutMs;

  const emit = (state, node, label, status) => {
    if (typeof onEvent === 'function') onEvent({ traceId: state.traceId, node, label, status });
  };

  async function timed(state, name, fn) {
    const start = Date.now();
    try {
      const data = await fn();
      return { data, entry: { tool: name, status: 'ok', durationMs: Date.now() - start } };
    } catch (err) {
      return { data: null, entry: { tool: name, status: 'error', durationMs: Date.now() - start, note: String(err.message).slice(0, 140) } };
    }
  }

  async function guardNode(state) {
    emit(state, 'guard', 'Checking request safety & plan tier', 'start');
    const g = evaluateInputGuardrail({ query: `${state.companySlug} ${state.goal}`.trim() });
    if (!g.allowed) {
      emit(state, 'guard', 'Request blocked by guardrail', 'done');
      return { blocked: g.safeMessage, trail: [{ tool: 'guard', status: 'blocked', durationMs: 0 }] };
    }
    emit(state, 'guard', `Active tier: ${state.planTier.toUpperCase()}`, 'done');
    return { blocked: null, trail: [{ tool: 'guard', status: 'ok', durationMs: 0 }] };
  }

  async function loadCompanyNode(state) {
    emit(state, 'loadCompany', `Loading ${state.companySlug} interview blueprint`, 'start');
    const r = await timed(state, 'load_company', () => companySvc.getCompanyDetail({ slug: state.companySlug, user: state.user }));
    if (!r.data) {
      emit(state, 'loadCompany', 'Company not found', 'done');
      return { blocked: r.entry.note || 'Company track not found.', trail: [r.entry] };
    }
    emit(state, 'loadCompany', `${r.data.company.name}: ${r.data.questions.length} problems loaded`, 'done');
    return { companyDetail: r.data, trail: [r.entry] };
  }

  async function inspectLearnerNode(state) {
    emit(state, 'inspectLearner', 'Reading your mastery, weak topics & history', 'start');
    if (!state.userId || state.userId === 'anonymous') {
      emit(state, 'inspectLearner', 'Sign in for personalized history', 'done');
      return { trail: [{ tool: 'inspect_learner', status: 'skipped', durationMs: 0 }] };
    }
    const [profileRes, pastRes] = await Promise.all([
      timed(state, 'get_my_learning_profile', () => callTool('get_my_learning_profile', {}, { service: deps.service, userId: state.userId, traceId: state.traceId })),
      timed(state, 'find_my_past_solutions', () => callTool('find_my_past_solutions', {
        query: `${state.companyDetail.company.name} ${Object.keys(state.companyDetail.company.topicWeights || {}).join(' ')}`,
        topK: 3,
      }, { service: deps.service, userId: state.userId, traceId: state.traceId })),
    ]);
    emit(state, 'inspectLearner', 'Profile loaded', 'done');
    return {
      learnerProfile: profileRes.data?.result || state.learnerProfile,
      pastSolutions: pastRes.data?.result?.matches || [],
      trail: [profileRes.entry, pastRes.entry],
    };
  }

  async function retrieveKnowledgeNode(state) {
    emit(state, 'retrieveKnowledge', 'Retrieving textbook & cheat-sheet context', 'start');
    const topTopics = Object.entries(state.companyDetail.company.topicWeights || {})
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 3)
      .map(([t]) => t);
    const q = `${state.companyDetail.company.name} coding interview ${topTopics.join(' ')} ${state.goal}`.trim();
    const res = await timed(state, 'query_dsa_knowledge_base', () =>
      callTool('query_dsa_knowledge_base', { query: q, topK: 4, mode: 'hybrid' }, { service: deps.service, userId: state.userId, traceId: state.traceId })
    );
    const matches = (res.data?.result?.matches || []).slice(0, 4);
    emit(state, 'retrieveKnowledge', `Found ${matches.length} grounded passages`, 'done');
    return { knowledgeMatches: matches, trail: [res.entry] };
  }

  async function buildPlanNode(state) {
    emit(state, 'buildPlan', 'Building tailored preparation plan', 'start');
    const planCfg = getPlanConfig(state.planTier, plans);
    const weakNames = (state.learnerProfile?.weakTopics || []).map((t) => t.topic);
    const recommended = pickRecommendedQuestions(state.companyDetail, weakNames);
    const ruleDays = buildRuleRoadmap(state.companyDetail, recommended, planCfg);
    emit(state, 'buildPlan', `${ruleDays.length || 1}-section plan drafted`, 'done');
    return { draftPlan: ruleDays, trail: [{ tool: 'build_plan', status: 'ok', durationMs: 0 }] };
  }

  async function writeGuideNode(state) {
    emit(state, 'writeGuide', 'Writing grounded advisor guide', 'start');
    const planCfg = getPlanConfig(state.planTier, plans);
    if (state.blocked || !state.companyDetail) {
      return {
        guide: CompanyGuideSchema.parse({
          blocked: state.blocked || 'Unable to generate guide.',
          planTier: state.planTier,
          modelLabel: planCfg.model.label,
          company: null,
          headline: state.blocked || 'Unable to generate guide.',
          focusAdvice: '',
          roadmapDays: [],
          recommendedQuestions: [],
          recommendedCheatSheets: [],
          mockDrillPrompts: [],
          weakTopicAlerts: [],
          sources: [],
          narrativeBy: 'rules',
          upgradeHint: null,
        }),
      };
    }

    const comp = state.companyDetail.company;
    const weakAlerts = (state.learnerProfile?.weakTopics || []).slice(0, 4).map((t) => ({
      topic: String(t.topic),
      accuracyPct: Math.round(Number(t.accuracy || 0) * 100),
    }));
    const recommended = pickRecommendedQuestions(state.companyDetail, weakAlerts.map((w) => w.topic));
    const sources = (state.knowledgeMatches || []).map((m, idx) => ({
      citationId: String(m.citationId || `src-${idx + 1}`),
      title: String(m.title || m.documentTitle || 'DSA Knowledge'),
      snippet: String(m.content || '').slice(0, 220),
    }));
    const validCitationIds = new Set(sources.map((s) => s.citationId));
    const cheatSheets = (state.companyDetail.cheatSheets || []).map((cs) => ({
      slug: cs.slug,
      title: cs.title,
      category: cs.category,
      unlocked: Boolean(cs.unlocked),
    }));

    const baseHeadline = `${comp.name} Prep Guide — ${comp.readinessPct}% ready (${planCfg.name} tier)`;
    const baseFocus = weakAlerts.length > 0
      ? `${comp.focusSummary} Based on your profile, prioritize ${weakAlerts.map((w) => w.topic).join(', ')} first before moving to harder rounds.`
      : `${comp.focusSummary} Focus bar: ${comp.timeComplexityBar}`;

    let narrativeBy = 'rules';
    let headline = baseHeadline;
    let focusAdvice = baseFocus;
    let roadmapDays = state.draftPlan;
    let mockDrillPrompts = planCfg.entitlements.advisorEliteRoadmap
      ? [
          `Explain your approach and worst-case Big-O for ${recommended[0]?.title || 'a graph problem'} in under 3 minutes.`,
          `What changes if input size grows to 10^6 and fits only in streaming memory?`,
          `Walk through 3 nasty edge cases before running any code.`,
        ]
      : [];

    const canCallModel = planCfg.limits.maxAdvisorDays > 0 && typeof llm?.generateStructured === 'function' && (deps.llmAvailable ?? config.llmAvailable);
    if (canCallModel) {
      const tieredLlm = typeof llm.forTier === 'function' ? llm.forTier(planCfg.model) : llm;
      try {
        const prompt = [
          `Write a concise, practical ${comp.name} DSA preparation guide tailored for a student on the ${planCfg.name} plan (${planCfg.limits.maxAdvisorDays}-day depth).`,
          'Only cite sourceId values that appear in the RETRIEVED_SOURCES list. Never invent company statistics or claim unverified facts.',
          `COMPANY: ${comp.name} | Bar: ${comp.timeComplexityBar}`,
          `ROUNDS: ${(comp.interviewRounds || []).join('; ')}`,
          `RECOMMENDED_PROBLEMS: ${recommended.map((q) => `${q.problemKey} (${q.difficulty}, ${q.roundType})`).join(', ')}`,
          `WEAK_TOPICS: ${weakAlerts.map((w) => `${w.topic} ${w.accuracyPct}%`).join(', ') || 'none recorded yet'}`,
          `STUDENT_GOAL: ${wrapUntrustedBlock('goal', state.goal || 'Crack the upcoming coding loop')}`,
          `RETRIEVED_SOURCES:\n${sources.map((s) => `[${s.citationId}] ${s.title}: ${s.snippet}`).join('\n') || 'none'}`,
          `Return JSON with keys: headline, focusAdvice, days (up to ${planCfg.entitlements.advisorEliteRoadmap ? 5 : 7} items with dayLabel, focus, action, problemKeys, sourceId), mockDrillPrompts (up to ${planCfg.entitlements.advisorEliteRoadmap ? 3 : 0} items).`,
        ].join('\n\n');

        const gen = await withTimeout(
          tieredLlm.generateStructured({
            systemInstruction: 'You are the DSA Studio Company Preparation Advisor. Be concrete, encouraging, concise, and strictly grounded in provided data.',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            schema: GuideNarrativeSchema,
            requiredFields: ['headline', 'focusAdvice'],
            maxOutputTokens: Math.min(planCfg.model.maxOutputTokens, 2000),
            traceId: state.traceId,
          }),
          llmTimeoutMs,
          'Advisor narrative timed out'
        );
        const parsed = gen?.data;
        if (parsed?.headline && parsed?.focusAdvice) {
          headline = scrubSensitiveOutput(parsed.headline);
          focusAdvice = scrubSensitiveOutput(parsed.focusAdvice);
          if (Array.isArray(parsed.days) && parsed.days.length > 0) {
            const validKeys = new Set((state.companyDetail.questions || []).map((q) => q.problemKey));
            roadmapDays = parsed.days.map((d) => ({
              dayLabel: d.dayLabel,
              focus: d.focus,
              action: scrubSensitiveOutput(d.action),
              problemKeys: (d.problemKeys || []).filter((k) => validKeys.has(k)),
              citationId: d.sourceId && validCitationIds.has(d.sourceId) ? d.sourceId : null,
            }));
          }
          if (planCfg.entitlements.advisorEliteRoadmap && Array.isArray(parsed.mockDrillPrompts) && parsed.mockDrillPrompts.length > 0) {
            mockDrillPrompts = parsed.mockDrillPrompts.map((p) => scrubSensitiveOutput(p));
          }
          narrativeBy = 'model';
        }
      } catch (err) {
        logger.warn({ event: 'company_advisor_fallback', traceId: state.traceId, error: err.message });
      }
    }

    const upgradeHint = state.planTier === 'free'
      ? 'Upgrade to Pro for a personalized 7-day plan & downloads, or Elite for 30-day roadmaps, flagship reasoning model & mock drills.'
      : state.planTier === 'pro'
        ? 'Upgrade to Elite for 30-day multi-round roadmaps, company-specific cheat sheets & flagship reasoning mock drills.'
        : null;

    emit(state, 'writeGuide', 'Guide ready', 'done');
    return {
      guide: CompanyGuideSchema.parse({
        blocked: null,
        planTier: state.planTier,
        modelLabel: planCfg.model.label,
        company: {
          slug: comp.slug,
          name: comp.name,
          tagline: comp.tagline,
          readinessPct: comp.readinessPct,
          solvedQuestions: comp.solvedQuestions,
          totalQuestions: comp.totalQuestions,
          interviewRounds: comp.interviewRounds || [],
          timeComplexityBar: comp.timeComplexityBar || '',
        },
        headline,
        focusAdvice,
        roadmapDays,
        recommendedQuestions: recommended,
        recommendedCheatSheets: cheatSheets,
        mockDrillPrompts,
        weakTopicAlerts: weakAlerts,
        sources,
        narrativeBy,
        upgradeHint,
      }),
    };
  }

  const graph = new StateGraph(AdvisorState)
    .addNode('guard', guardNode)
    .addNode('loadCompany', loadCompanyNode)
    .addNode('inspectLearner', inspectLearnerNode)
    .addNode('retrieveKnowledge', retrieveKnowledgeNode)
    .addNode('buildPlan', buildPlanNode)
    .addNode('writeGuide', writeGuideNode)
    .addEdge(START, 'guard')
    .addConditionalEdges('guard', (s) => (s.blocked ? 'writeGuide' : 'loadCompany'), ['writeGuide', 'loadCompany'])
    .addConditionalEdges('loadCompany', (s) => (s.blocked ? 'writeGuide' : 'inspectLearner'), ['writeGuide', 'inspectLearner'])
    .addEdge('inspectLearner', 'retrieveKnowledge')
    .addEdge('retrieveKnowledge', 'buildPlan')
    .addEdge('buildPlan', 'writeGuide')
    .addEdge('writeGuide', END);

  return graph.compile();
}

export async function runCompanyAdvisor({ user, companySlug, goal = '', daysAvailable = 7, traceId = `adv-${Date.now()}`, onEvent = null, deps = {} }) {
  const planTier = resolveEffectivePlan(user, deps.plans || ACTIVE_PLANS);
  const app = createCompanyAdvisorGraph({ ...deps, onEvent });
  const finalState = await app.invoke({
    user,
    userId: user?.id || 'anonymous',
    planTier,
    companySlug: String(companySlug || 'google').trim().toLowerCase(),
    goal: String(goal || '').slice(0, 600),
    daysAvailable: Math.max(1, Math.min(30, Number(daysAvailable) || 7)),
    traceId,
  });
  return { guide: finalState.guide, trail: finalState.trail || [] };
}
