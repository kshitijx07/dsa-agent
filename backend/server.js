import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';
import config from '../config/index.js';
import { dsaService } from '../services/dsaService.js';
import { authService } from '../services/authService.js';
import { platformService } from '../services/platformService.js';
import { cacheService } from '../services/cacheService.js';
import { billingService } from '../services/billingService.js';
import { gamificationService, XP_VALUES } from '../services/gamificationService.js';
import { companyService } from '../services/companyService.js';
import { learnerMemoryService } from '../services/learnerMemoryService.js';
import { checkDatabaseHealth, closePool } from '../db/pool.js';
import { requestSanitizerMiddleware } from './middleware/sanitizer.js';
import { traceMiddleware, errorHandlerMiddleware, publicErrorMessage } from './middleware/trace.js';
import { logger } from '../core/utils/logger.js';
import { createAuthMiddleware, requireAuth, requireRole } from './middleware/auth.js';
import { enforceQuota, enforceChatInputLimits, requireEntitlement } from './middleware/entitlements.js';
import { CSP_DIRECTIVES, buildCorsOriginCheck } from './middleware/securityHeaders.js';
import { createApiRateLimiter } from './middleware/rateLimiter.js';
import { ALLOWED_LANGUAGES } from '../execution/languages.js';
import { listSupportedConnectors } from '../ingestion/connectors/registry.js';

// Only these retrieval filters may come from a client. Identity (userId / owner)
// is always taken from the authenticated session, never from the request body,
// so any other key — including userId — is rejected with 400.
const RetrievalFiltersSchema = z
  .object({
    docType: z.string().max(60).optional(),
    language: z.string().max(30).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    sourceType: z.string().max(60).optional(),
    topics: z.array(z.string().max(80)).max(20).optional(),
    visibility: z.enum(['shared', 'private']).optional(),
  })
  .strict();

const ChatRequestSchema = z.object({
  question: z.string().min(1).max(24000),
  submittedCode: z.string().max(32000).optional().default(''),
  language: z.enum(['cpp', 'java', 'python', 'javascript', 'agnostic']).optional().default('python'),
  hintMode: z.boolean().optional().default(false),
  revealSolution: z.boolean().optional().default(false),
  executeCode: z.boolean().optional().default(false),
  problemKey: z.string().max(120).nullable().optional().default(null),
  threadId: z.string().max(120).optional().default('default-thread'),
  retrievalMode: z.enum(['hybrid', 'dense', 'lexical']).optional().default('hybrid'),
  filters: RetrievalFiltersSchema.optional().default({}),
  history: z.array(z.any()).optional().default([]),
  imageAttachment: z
    .object({
      mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
      dataBase64: z.string().min(16).max(4000000),
      fileName: z.string().max(120).optional(),
    })
    .nullable()
    .optional()
    .default(null),
});

const NoteUploadSchema = z.object({
  title: z.string().max(200).optional().default(''),
  fileName: z.string().min(1).max(160),
  contentText: z.string().max(2000000).optional().default(''),
  contentBase64: z.string().max(3500000).optional().default(''),
  language: z.enum(['cpp', 'java', 'python', 'javascript', 'agnostic']).optional().default('agnostic'),
  topics: z.array(z.string().max(60)).max(12).optional().default([]),
});

const LearnerReviewSchema = z.object({
  topic: z.string().min(1).max(80),
  quality: z.coerce.number().int().min(0).max(5).default(4),
});

const GitHubSyncSchema = z.object({
  repoUrl: z.string().url().max(300),
  branch: z.string().max(80).optional().default(''),
  limit: z.coerce.number().int().min(1).max(20).optional().default(8),
});

const SaveSubmissionSchema = z.object({
  problemKey: z.string().max(120).optional().default('custom'),
  title: z.string().max(200).optional().default(''),
  language: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
  code: z.string().min(1).max(32000),
  takeaway: z.string().max(500).optional().default(''),
  topics: z.array(z.string().max(60)).max(10).optional().default([]),
});

const EditorialSliceSchema = z.object({
  code: z.string().max(32000).optional().default(''),
  language: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
  editorialText: z.string().min(10).max(20000),
});

const MicroQuizRequestSchema = z.object({
  topic: z.string().max(120).optional().default(''),
});

const McpQuerySchema = z.object({
  // Same limit as a chat question: the chat's knowledge tool sends the whole message.
  query: z.string().min(1).max(8000),
  topK: z.coerce.number().int().min(1).max(20).optional().default(5),
  mode: z.enum(['hybrid', 'dense', 'lexical']).optional().default('hybrid'),
  filters: RetrievalFiltersSchema.optional().default({}),
});

const AnalyzeSchema = z.object({
  codeOrDescription: z.string().min(1).max(32000),
  language: z.enum(['cpp', 'java', 'python', 'javascript', 'agnostic']).optional().default('python'),
});

const HintsSchema = z.object({
  problemStatement: z.string().max(8000).optional().default(''),
  problemKey: z.string().max(120).nullable().optional().default(null),
  hintLevel: z.coerce.number().int().min(1).max(3).optional().default(1),
  language: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
});

const ValidateSchema = z.object({
  code: z.string().min(1).max(32000),
  language: z.enum(['cpp', 'java', 'python', 'javascript']),
  problemKey: z.string().max(120).nullable().optional().default(null),
  testCases: z.array(z.any()).nullable().optional().default(null),
  execute: z.boolean().optional().default(true),
});

const CoachRequestSchema = z.object({
  problemKey: z.string().max(120).nullable().optional().default(null),
  problemStatement: z.string().max(8000).optional().default(''),
  code: z.string().min(1).max(12000), // the same limit as the validate/analyze tools the coach calls
  language: z.enum(['cpp', 'java', 'python', 'javascript']),
  revealSolution: z.boolean().optional().default(false),
});

const BriefRequestSchema = z.object({
  problemKey: z.string().max(120).nullable().optional().default(null),
  problemStatement: z.string().max(8000).optional().default(''),
  language: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
  revealSolution: z.boolean().optional().default(false),
});

const LessonSchema = z.object({
  problemKey: z.string().max(120).nullable().optional().default(null),
  problemTitle: z.string().max(200).optional().default(''),
  language: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
  verdict: z.string().max(200).optional().default(''),
  headline: z.string().max(300).optional().default(''),
  missingIdea: z.string().min(10).max(1200),
  hint: z.string().max(800).optional().default(''),
  bugTypes: z.array(z.string().max(60)).max(10).optional().default([]),
  sources: z.array(z.string().max(200)).max(8).optional().default([]),
});

const IngestionSyncSchema = z.object({
  sourceKey: z.string().min(1).max(120),
  name: z.string().min(1).max(200).optional(),
  sourceType: z.enum(['pdf', 'markdown', 'codeforces', 'url', 'github']),
  uri: z.string().min(1).max(1000).optional().default('./docs/dsa.pdf'),
  tags: z.array(z.string()).optional().default([]),
  limit: z.coerce.number().int().min(1).max(50).optional().default(15),
  mode: z.enum(['incremental', 'full']).optional().default('incremental'),
  asyncQueue: z.boolean().optional().default(false),
  license: z.string().max(200).optional().default('unspecified'),
  attribution: z.string().max(300).optional().default(''),
});

const RegisterSchema = z.object({
  email: z.string().email().max(200),
  name: z.string().min(2).max(120),
  password: z.string().min(8).max(128),
});

const LoginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(128),
});

const CreateConversationSchema = z.object({
  threadId: z.string().max(120).optional(),
  title: z.string().min(1).max(120).optional().default('New chat'),
  mode: z.enum(['standard', 'hint_first', 'debug']).optional().default('standard'),
  preferredLanguage: z.enum(['cpp', 'java', 'python', 'javascript']).optional().default('python'),
});

const UpdateConversationSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  mode: z.enum(['standard', 'hint_first', 'debug']).optional(),
  preferredLanguage: z.enum(['cpp', 'java', 'python', 'javascript']).optional(),
});

const PlatformImportSchema = z.object({
  problemKey: z.string().max(120).optional(),
  title: z.string().max(200).optional().default(''),
  platform: z.enum(['codeforces', 'leetcode', 'curated', 'external_url']).optional().default('codeforces'),
  sourceUrl: z.string().max(1000).nullable().optional().default(null),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
  rating: z.coerce.number().int().min(400).max(4000).nullable().optional().default(null),
  topics: z.array(z.string()).optional().default([]),
  statement: z.string().max(8000).optional().default(''),
  constraintsText: z.string().max(2000).optional().default(''),
  hints: z.array(z.string()).optional().default([]),
});

function validateBody(schema) {
  return (req, _res, next) => {
    try {
      req.body = schema.parse(req.body || {});
      next();
    } catch (err) {
      next(err);
    }
  };
}

function parseBoundedLimit(raw, defaultVal = 20, maxVal = 100) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return defaultVal;
  return Math.min(maxVal, Math.floor(n));
}

const CheckoutSchema = z.object({
  planTier: z.enum(['free', 'pro', 'elite']),
  billingCycle: z.enum(['monthly', 'annual']).optional().default('monthly'),
  idempotencyKey: z.string().max(120).optional().default(''),
});

const RazorpayVerifySchema = z.object({
  orderId: z.string().min(4).max(160),
  paymentId: z.string().max(160).optional().default(''),
  signature: z.string().max(256).optional().default(''),
  simulateResult: z.enum(['success', 'failure']).optional().default('success'),
});

const LeaderboardPrefsSchema = z.object({
  displayHandle: z.string().min(2).max(32).optional(),
  showOnLeaderboard: z.boolean().optional(),
  targetCompanySlug: z.string().max(60).nullable().optional(),
});

const CompanyProgressSchema = z.object({
  problemKey: z.string().min(1).max(120),
  status: z.enum(['todo', 'in_progress', 'solved']).optional().default('solved'),
  confidence: z.coerce.number().int().min(1).max(5).optional().default(3),
  notes: z.string().max(1000).optional().default(''),
});

const AdvisorRequestSchema = z.object({
  companySlug: z.string().min(2).max(60),
  goal: z.string().max(600).optional().default(''),
  daysAvailable: z.coerce.number().int().min(1).max(30).optional().default(7),
});

const AdminRoleSchema = z.object({
  role: z.enum(['user', 'mentor', 'admin']),
});

const AdminPlanSchema = z.object({
  planTier: z.enum(['free', 'pro', 'elite']),
  billingCycle: z.enum(['monthly', 'annual']).optional().default('monthly'),
  expiresInSeconds: z.coerce.number().int().min(60).max(365 * 86400).optional(),
});

export function createApp(service = dsaService, deps = {}) {
  const checkDb = deps.checkDatabaseHealth || checkDatabaseHealth;
  const authSvc = deps.authService || authService;
  const platSvc = deps.platformService || platformService;
  const billSvc = deps.billingService || billingService;
  const gameSvc = deps.gamificationService || gamificationService;
  const compSvc = deps.companyService || companyService;
  const memSvc = deps.learnerMemoryService || learnerMemoryService;
  const quotaOpts = deps.quotaDbQuery ? { dbQuery: deps.quotaDbQuery } : {};
  const quotaGuard = (metric, extra = {}) =>
    deps.skipQuotas ? (_req, _res, next) => next() : enforceQuota(metric, { ...quotaOpts, ...extra });
  const app = express();
  // Without this, behind the load balancer every client has the balancer's IP (one shared rate limit).
  app.set('trust proxy', deps.trustProxy ?? config.trustProxy);

  app.use(helmet({ contentSecurityPolicy: { useDefaults: false, directives: CSP_DIRECTIVES } }));
  app.use(
    cors({
      origin: buildCorsOriginCheck({ nodeEnv: config.nodeEnv, corsOrigins: config.corsOrigins }),
      credentials: true,
    })
  );

  // Webhooks need exact raw request bytes for HMAC signature verification (must precede express.json).
  app.post('/api/v1/billing/webhook/stripe', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res, next) => {
    try {
      const result = await billSvc.handleStripeWebhook({
        rawBody: req.body,
        signatureHeader: req.headers['stripe-signature'],
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/billing/webhook/razorpay', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res, next) => {
    try {
      const result = await billSvc.handleRazorpayWebhook({
        rawBody: req.body,
        signatureHeader: req.headers['x-razorpay-signature'],
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.use(express.json({ limit: config.requestBodyLimit }));
  app.use(traceMiddleware);
  app.use(requestSanitizerMiddleware);
  app.use(express.static('dist'));

  // Health Endpoints (independent from /api/stats)
  app.get('/health/live', (_req, res) => {
    res.status(200).json({
      status: 'alive',
      service: 'dsa-intelligence-platform',
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.get('/health/ready', async (req, res) => {
    const db = await checkDb();
    const ready = db.healthy && db.pgvectorInstalled;
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'degraded',
      vectorStoreBackend: config.vectorStoreBackend,
      database: db,
      traceId: req.traceId,
    });
  });

  const apiRouter = express.Router();
  const authRateLimiter = createApiRateLimiter({ max: 25, keyPrefix: 'auth' });
  const apiRateLimiter = createApiRateLimiter();

  // Authentication Endpoints (strict brute-force limit by IP, public register/login)
  apiRouter.post('/auth/register', authRateLimiter, async (req, res, next) => {
    try {
      const payload = RegisterSchema.parse(req.body);
      const session = await authSvc.register(payload);
      res.status(201).json(session);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/auth/login', authRateLimiter, async (req, res, next) => {
    try {
      const payload = LoginSchema.parse(req.body);
      const session = await authSvc.login(payload);
      res.json(session);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/plans', (_req, res) => {
    res.json(billSvc.getPublicCatalog());
  });

  apiRouter.use(createAuthMiddleware(authSvc, { authMode: deps.authMode }));
  apiRouter.use((req, res, next) => {
    if (req.user) {
      res.setHeader('X-RateLimit-Plan', req.user.effectivePlan || req.user.planTier || 'free');
    }
    next();
  });
  apiRouter.use(apiRateLimiter);

  apiRouter.post('/auth/logout', async (req, res, next) => {
    try {
      const bearer = req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '';
      const result = await authSvc.logout(bearer);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user, authType: req.authType });
  });

  // Billing & Subscriptions
  apiRouter.get('/billing/subscription', requireAuth, async (req, res, next) => {
    try {
      res.json(await billSvc.getSubscriptionForUser(req.user));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/billing/checkout', requireAuth, async (req, res, next) => {
    try {
      const payload = CheckoutSchema.parse(req.body || {});
      res.json(await billSvc.createCheckout({ user: req.user, ...payload }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/billing/razorpay/verify', requireAuth, async (req, res, next) => {
    try {
      const payload = RazorpayVerifySchema.parse(req.body || {});
      res.json(await billSvc.verifyRazorpayCheckout({ user: req.user, ...payload }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/billing/cancel', requireAuth, async (req, res, next) => {
    try {
      res.json(await billSvc.cancelSubscription({ user: req.user }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/billing/history', requireAuth, async (req, res, next) => {
    try {
      const history = await billSvc.listBillingHistory(req.user.id, parseBoundedLimit(req.query.limit, 20, 100));
      res.json({ history });
    } catch (err) {
      next(err);
    }
  });

  // Interactive Journey Dashboard & Global Leaderboard
  apiRouter.get('/dashboard', requireAuth, async (req, res, next) => {
    try {
      res.json(await gameSvc.getDashboardData({ user: req.user, learnerMemoryService: memSvc }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/leaderboard', requireAuth, async (req, res, next) => {
    try {
      const windowParam = String(req.query.window || 'all');
      const companyParam = String(req.query.company || '');
      if (companyParam && req.user.role !== 'admin' && req.user.role !== 'mentor' && req.user.effectivePlan === 'free') {
        return res.status(403).json({
          error: 'Filtering the leaderboard by company track requires Pro or Elite.',
          code: 'UPGRADE_REQUIRED',
          currentPlan: 'free',
          requiredPlan: 'pro',
          upgradeUrl: '/plans',
          traceId: req.traceId,
        });
      }
      res.json(await gameSvc.getLeaderboard({
        userId: req.user.id,
        window: windowParam,
        companySlug: companyParam,
        limit: parseBoundedLimit(req.query.limit, 50, 100),
      }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.patch('/leaderboard/preferences', requireAuth, async (req, res, next) => {
    try {
      const payload = LeaderboardPrefsSchema.parse(req.body || {});
      res.json({ preferences: await gameSvc.updatePreferences({ userId: req.user.id, role: req.user.role, ...payload }) });
    } catch (err) {
      next(err);
    }
  });

  // Company-Specific Prep Tracks & Cheat Sheets
  apiRouter.get('/companies', requireAuth, async (req, res, next) => {
    try {
      res.json({ companies: await compSvc.listCompanies({ user: req.user }) });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/companies/:slug', requireAuth, async (req, res, next) => {
    try {
      res.json(await compSvc.getCompanyDetail({
        slug: req.params.slug,
        user: req.user,
        roundType: String(req.query.round || ''),
        difficulty: String(req.query.difficulty || ''),
      }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/companies/:slug/progress', requireAuth, async (req, res, next) => {
    try {
      const payload = CompanyProgressSchema.parse(req.body || {});
      res.json(await compSvc.updateQuestionProgress({
        user: req.user,
        companySlug: req.params.slug,
        ...payload,
      }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/cheat-sheets', requireAuth, async (req, res, next) => {
    try {
      res.json({
        cheatSheets: await compSvc.listCheatSheets({
          user: req.user,
          category: String(req.query.category || ''),
          companySlug: String(req.query.company || ''),
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/cheat-sheets/:slug', requireAuth, async (req, res, next) => {
    try {
      res.json({ cheatSheet: await compSvc.getCheatSheet({ slug: req.params.slug, user: req.user }) });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/cheat-sheets/:slug/download', requireAuth, async (req, res, next) => {
    try {
      const sheet = await compSvc.getCheatSheet({ slug: req.params.slug, user: req.user, requireDownload: true });
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${sheet.slug}.md"`);
      res.send(sheet.contentMd);
    } catch (err) {
      next(err);
    }
  });

  // Company Preparation Guide Agent (REST + SSE)
  apiRouter.post('/advisor', requireAuth, validateBody(AdvisorRequestSchema), quotaGuard('advisor_runs'), async (req, res, next) => {
    try {
      const payload = AdvisorRequestSchema.parse(req.body || {});
      res.json(await service.adviseCompanyPrep({ user: req.user, ...payload, traceId: req.traceId }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/advisor/stream', requireAuth, validateBody(AdvisorRequestSchema), quotaGuard('advisor_runs'), async (req, res, next) => {
    try {
      const payload = AdvisorRequestSchema.parse(req.body || {});
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const writeEvent = (eventName, data) => res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
      writeEvent('start', { traceId: req.traceId });
      const result = await service.adviseCompanyPrep({
        user: req.user,
        ...payload,
        traceId: req.traceId,
        onEvent: (evt) => writeEvent('agent_progress', evt),
      });
      writeEvent('complete', result);
      res.end();
    } catch (err) {
      if (res.headersSent) {
        logger.error({ event: 'advisor_stream_error', traceId: req.traceId, message: err.message });
        res.write(`event: error\ndata: ${JSON.stringify({ error: publicErrorMessage(err), traceId: req.traceId })}\n\n`);
        res.end();
      } else {
        next(err);
      }
    }
  });

  // Admin Console APIs (RBAC: admin role only)
  apiRouter.get('/admin/overview', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      res.json(await billSvc.getAdminOverview());
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/admin/users', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const users = await billSvc.listAdminUsers({
        search: String(req.query.q || ''),
        limit: parseBoundedLimit(req.query.limit, 50, 200),
      });
      res.json({ users });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.patch('/admin/users/:id/role', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const { role } = AdminRoleSchema.parse(req.body || {});
      res.json({ user: await billSvc.adminUpdateUserRole({ targetUserId: req.params.id, role, actorId: req.user.id }) });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.patch('/admin/users/:id/plan', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const payload = AdminPlanSchema.parse(req.body || {});
      res.json({ subscription: await billSvc.adminGrantPlan({ targetUserId: req.params.id, ...payload, actorId: req.user.id }) });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/admin/billing/expire-sweep', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      res.json(await billSvc.expireEndedSubscriptions());
    } catch (err) {
      next(err);
    }
  });

  const handleChat = async (req, res, next) => {
    try {
      const payload = ChatRequestSchema.parse(req.body);
      const result = await service.chatOrSolve({
        ...payload,
        user: req.user,
        userId: req.user?.id || 'anonymous',
        traceId: req.traceId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  const handleChatStream = async (req, res, next) => {
    try {
      const payload = ChatRequestSchema.parse(req.body);
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const writeEvent = (eventName, data) => {
        res.write(`event: ${eventName}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      };

      writeEvent('start', { traceId: req.traceId, threadId: payload.threadId });
      const result = await service.chatOrSolve({
        ...payload,
        user: req.user,
        userId: req.user?.id || 'anonymous',
        traceId: req.traceId,
        onEvent: (evt) => {
          if (evt?.type === 'token') {
            writeEvent('token', { traceId: req.traceId, delta: evt.delta });
          } else {
            writeEvent('agent_progress', evt);
          }
        },
      });
      writeEvent('complete', result);
      res.end();
    } catch (err) {
      if (res.headersSent) {
        logger.error({ event: 'chat_stream_error', traceId: req.traceId, message: err.message });
        res.write(`event: error\ndata: ${JSON.stringify({ error: publicErrorMessage(err), traceId: req.traceId })}\n\n`);
        res.end();
      } else {
        next(err);
      }
    }
  };

  apiRouter.get('/conversations', requireAuth, async (req, res, next) => {
    try {
      const conversations = await service.listConversations({
        userId: req.user.id,
        role: req.user.role,
        limit: parseBoundedLimit(req.query.limit, 25, 100),
      });
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/conversations', requireAuth, async (req, res, next) => {
    try {
      const payload = CreateConversationSchema.parse(req.body || {});
      const conversation = await service.createConversation({
        conversationId: payload.threadId,
        userId: req.user.id,
        role: req.user.role,
        title: payload.title,
        mode: payload.mode,
        preferredLanguage: payload.preferredLanguage,
      });
      res.status(201).json({ conversation });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/conversations/:threadId', requireAuth, async (req, res, next) => {
    try {
      const detail = await service.getConversationDetail({
        conversationId: req.params.threadId,
        userId: req.user.id,
        role: req.user.role,
        limit: parseBoundedLimit(req.query.limit, 30, 100),
      });
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.patch('/conversations/:threadId', requireAuth, async (req, res, next) => {
    try {
      const payload = UpdateConversationSchema.parse(req.body || {});
      const conversation = await service.updateConversation({
        conversationId: req.params.threadId,
        userId: req.user.id,
        role: req.user.role,
        ...payload,
      });
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.delete('/conversations/:threadId', requireAuth, async (req, res, next) => {
    try {
      const result = await service.deleteConversation({
        conversationId: req.params.threadId,
        userId: req.user.id,
        role: req.user.role,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  const chatGuards = [
    validateBody(ChatRequestSchema),
    enforceChatInputLimits(),
    quotaGuard('chat_messages'),
    quotaGuard('vision_images', { shouldConsume: (req) => Boolean(req.body?.imageAttachment?.dataBase64) }),
  ];
  apiRouter.post('/chat', ...chatGuards, handleChat);
  apiRouter.post('/chat/stream', ...chatGuards, handleChatStream);

  // Coach: one agent run over the learner's attempt. Always runs as the signed-in user.
  apiRouter.post('/coach', requireAuth, validateBody(CoachRequestSchema), quotaGuard('coach_runs'), async (req, res, next) => {
    try {
      const payload = CoachRequestSchema.parse(req.body || {});
      const out = await service.coachAttempt({ ...payload, userId: req.user.id, traceId: req.traceId });
      await gameSvc.awardXp({
        userId: req.user.id,
        eventKey: `coach:${req.user.id}:${payload.problemKey || 'custom'}:${new Date().toISOString().slice(0, 10)}`,
        eventType: 'coach_completed',
        xp: XP_VALUES.coach_completed,
      });
      res.json(out);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/coach/stream', requireAuth, validateBody(CoachRequestSchema), quotaGuard('coach_runs'), async (req, res, next) => {
    try {
      const payload = CoachRequestSchema.parse(req.body || {});
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const writeEvent = (eventName, data) => res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);

      writeEvent('start', { traceId: req.traceId });
      const result = await service.coachAttempt({
        ...payload,
        userId: req.user.id,
        traceId: req.traceId,
        onEvent: (evt) => writeEvent('agent_progress', evt),
      });
      writeEvent('complete', result);
      res.end();
    } catch (err) {
      if (res.headersSent) {
        logger.error({ event: 'coach_stream_error', traceId: req.traceId, message: err.message });
        res.write(`event: error\ndata: ${JSON.stringify({ error: publicErrorMessage(err), traceId: req.traceId })}\n\n`);
        res.end();
      } else {
        next(err);
      }
    }
  });

  // Problem Brief: retrieval before coding. Works without a login (textbook only); a login adds the
  // learner's own notes, lessons, past solutions and repeated mistakes.
  apiRouter.post('/brief', validateBody(BriefRequestSchema), quotaGuard('brief_runs'), async (req, res, next) => {
    try {
      const payload = BriefRequestSchema.parse(req.body || {});
      res.json(await service.briefProblem({ ...payload, userId: req.user?.id || 'anonymous', traceId: req.traceId }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/brief/stream', validateBody(BriefRequestSchema), quotaGuard('brief_runs'), async (req, res, next) => {
    try {
      const payload = BriefRequestSchema.parse(req.body || {});
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const writeEvent = (eventName, data) => res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);

      writeEvent('start', { traceId: req.traceId });
      const result = await service.briefProblem({
        ...payload,
        userId: req.user?.id || 'anonymous',
        traceId: req.traceId,
        onEvent: (evt) => writeEvent('agent_progress', evt),
      });
      writeEvent('complete', result);
      res.end();
    } catch (err) {
      if (res.headersSent) {
        logger.error({ event: 'brief_stream_error', traceId: req.traceId, message: err.message });
        res.write(`event: error\ndata: ${JSON.stringify({ error: publicErrorMessage(err), traceId: req.traceId })}\n\n`);
        res.end();
      } else {
        next(err);
      }
    }
  });

  // Lesson write-back: what an attempt taught the learner goes into their private library.
  apiRouter.post('/lessons', requireAuth, async (req, res, next) => {
    try {
      const payload = LessonSchema.parse(req.body || {});
      res.status(201).json(await service.saveLessonCard({ ...payload, userId: req.user.id, traceId: req.traceId }));
    } catch (err) {
      next(err);
    }
  });

  // My Revision Pack: built only from the signed-in learner's own history (lessons, past mistakes, memory).
  apiRouter.get('/revision-pack', requireAuth, async (req, res, next) => {
    try {
      res.json(await service.buildRevisionPack({ userId: req.user.id, traceId: req.traceId }));
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/mcp/query', async (req, res, next) => {
    try {
      const payload = McpQuerySchema.parse(req.body);
      const result = await service.queryKnowledgeBase({
        ...payload,
        userId: req.user?.id || 'anonymous',
        traceId: req.traceId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // User-Scoped "Bring Your Own Notes" Private RAG APIs
  apiRouter.get('/notes', requireAuth, async (req, res, next) => {
    try {
      const notes = await service.listPersonalNotes(req.user.id);
      res.json({ notes });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/notes/upload', requireAuth, async (req, res, next) => {
    try {
      const payload = NoteUploadSchema.parse(req.body || {});
      const result = await service.uploadPersonalNote({
        ...payload,
        userId: req.user.id,
        traceId: req.traceId,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/notes/github-sync', requireAuth, requireEntitlement('githubSync'), validateBody(GitHubSyncSchema), quotaGuard('github_syncs'), async (req, res, next) => {
    try {
      const payload = GitHubSyncSchema.parse(req.body || {});
      const result = await service.syncGitHubRepoNotes({
        ...payload,
        userId: req.user.id,
        traceId: req.traceId,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/submissions/save', requireAuth, async (req, res, next) => {
    try {
      const payload = SaveSubmissionSchema.parse(req.body || {});
      const result = await service.saveSubmissionMemory({
        ...payload,
        userId: req.user.id,
        traceId: req.traceId,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/knowledge/quiz', async (req, res, next) => {
    try {
      const payload = MicroQuizRequestSchema.parse(req.body || {});
      const result = await service.generateMicroQuiz({
        userId: req.user?.id || 'anonymous',
        topic: payload.topic,
        traceId: req.traceId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.delete('/notes/:documentId', requireAuth, async (req, res, next) => {
    try {
      const result = await service.deletePersonalNote({
        documentId: req.params.documentId,
        userId: req.user.id,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Long-Term Learner Memory & Spaced Repetition Scheduler APIs
  apiRouter.get('/learner/memory', requireAuth, async (req, res, next) => {
    try {
      const profile = await service.getLearnerMemory(req.user.id);
      res.json(profile);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/learner/review', requireAuth, async (req, res, next) => {
    try {
      const payload = LearnerReviewSchema.parse(req.body || {});
      const updated = await service.submitLearnerReview({
        userId: req.user.id,
        topic: payload.topic,
        quality: payload.quality,
      });
      res.json({ review: updated });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/mcp/analyze', async (req, res, next) => {
    try {
      const payload = AnalyzeSchema.parse(req.body);
      const result = await service.analyzeCode({ ...payload, traceId: req.traceId });
      res.json({
        ...result,
        // Backward-compatible string field for legacy callers
        analysisText: JSON.stringify(result.analysis, null, 2),
      });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/problems', async (req, res, next) => {
    try {
      const problems = await service.searchProblems({
        query: String(req.query.q || ''),
        difficulty: String(req.query.difficulty || ''),
        topic: String(req.query.topic || ''),
        limit: parseBoundedLimit(req.query.limit, 20, 100),
      });
      res.json({ problems, supportedLanguages: ALLOWED_LANGUAGES });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/problems/:problemKey', async (req, res, next) => {
    try {
      const data = await service.getProblemContext({
        problemKey: req.params.problemKey,
        userId: req.user?.id || 'anonymous',
        language: String(req.query.language || 'python'),
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/problems/:problemKey/templates', async (req, res, next) => {
    try {
      const templates = await service.getStarterTemplates({
        problemKey: req.params.problemKey,
        query: String(req.query.q || ''),
        language: String(req.query.language || 'python'),
        userId: req.user?.id || 'anonymous',
      });
      res.json({ templates });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/problems/:problemKey/editorial-slice', async (req, res, next) => {
    try {
      const payload = EditorialSliceSchema.parse(req.body || {});
      const result = await service.sliceEditorialHint({
        problemKey: req.params.problemKey,
        ...payload,
        traceId: req.traceId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Live Coding Platform APIs (Official Codeforces Public REST API & Authorized URL Problem Import)
  apiRouter.get('/platforms/codeforces/problems', async (req, res, next) => {
    try {
      const data = await platSvc.fetchCodeforcesProblems({
        tag: String(req.query.tag || ''),
        q: String(req.query.q || ''),
        minRating: req.query.minRating ?? null,
        maxRating: req.query.maxRating ?? null,
        limit: parseBoundedLimit(req.query.limit, 20, 50),
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/platforms/codeforces/contests', async (req, res, next) => {
    try {
      const data = await platSvc.fetchCodeforcesContests({
        limit: parseBoundedLimit(req.query.limit, 8, 20),
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  // Logged-in users may add NEW problems; only admins may change existing ones or add 'curated'.
  apiRouter.post('/platforms/import', requireAuth, async (req, res, next) => {
    try {
      const payload = PlatformImportSchema.parse(req.body || {});
      const problem = await platSvc.importProblemToCatalog({
        ...payload,
        userId: req.user.id,
        actorRole: req.user.role,
      });
      res.status(201).json({ problem });
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/hints', async (req, res, next) => {
    try {
      const payload = HintsSchema.parse(req.body);
      const result = await service.generateProgressiveHints({
        ...payload,
        userId: req.user?.id || 'anonymous',
        traceId: req.traceId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/validate', validateBody(ValidateSchema), quotaGuard('sandbox_runs'), async (req, res, next) => {
    try {
      const payload = ValidateSchema.parse(req.body);
      const result = await service.validateSolution({
        ...payload,
        userId: req.user?.id || 'anonymous',
        traceId: req.traceId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.post('/ingestion/sync', requireRole('admin'), async (req, res, next) => {
    try {
      const payload = IngestionSyncSchema.parse(req.body);
      const result = await service.triggerSourceSync({
        sourceConfig: {
          sourceKey: payload.sourceKey,
          name: payload.name || payload.sourceKey,
          sourceType: payload.sourceType,
          connectorType: payload.sourceType,
          uri: payload.uri,
          tags: payload.tags,
          limit: payload.limit,
          license: payload.license,
          attribution: payload.attribution,
        },
        mode: payload.mode,
        asyncQueue: payload.asyncQueue,
        triggeredBy: req.user?.id || 'admin',
      });
      res.status(payload.asyncQueue ? 202 : 200).json(result);
    } catch (err) {
      next(err);
    }
  });

  apiRouter.get('/ingestion/jobs', requireRole('admin'), async (req, res, next) => {
    try {
      const jobs = await service.listIngestionJobs(parseBoundedLimit(req.query.limit, 20, 100));
      res.json({ jobs, supportedConnectors: listSupportedConnectors() });
    } catch (err) {
      next(err);
    }
  });

  // Platform internals (DB health, modes, metrics): admins only.
  apiRouter.get('/stats', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      const stats = await service.getPlatformStats();
      res.json(stats);
    } catch (err) {
      next(err);
    }
  });

  // Mount both versioned /api/v1 and backward-compatible /api
  app.use('/api/v1', apiRouter);
  app.use('/api', apiRouter);

  // SPA fallback for client-side navigation when built into dist/
  const indexHtml = path.resolve('dist', 'index.html');
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
      return next();
    }
    if (fs.existsSync(indexHtml)) {
      return res.sendFile(indexHtml);
    }
    return next();
  });

  app.use(errorHandlerMiddleware);
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = createApp();
  await authService.ensureSeedAdmin();
  await billingService.expireEndedSubscriptions().catch(() => {});
  const expiryTimer = setInterval(() => {
    billingService.expireEndedSubscriptions().catch(() => {});
  }, 5 * 60 * 1000);
  if (typeof expiryTimer.unref === 'function') expiryTimer.unref();

  const server = app.listen(config.port, () => {
    console.log(`🌐 DSA Intelligence API Server running on http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    clearInterval(expiryTimer);
    server.close(async () => {
      await cacheService.close();
      await closePool();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
