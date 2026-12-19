import * as dotenv from 'dotenv';
import { z } from 'zod';

/**
 * Which env file to load. Node's test runner sets NODE_TEST_CONTEXT in every test process, so tests
 * read only .env.test (an isolated database and Redis index) and never the developer's .env.
 */
export function envFileFor(env = process.env) {
  return env.NODE_TEST_CONTEXT ? '.env.test' : '.env';
}

dotenv.config({ path: envFileFor() });

const ConfigSchema = z.object({
  nodeEnv: z.enum(['development', 'test', 'production']).default('development'),
  port: z.coerce.number().int().positive().default(3001),
  // Number of reverse proxies (load balancer, ingress) in front of the app. 0 = trust none, so
  // X-Forwarded-For is ignored. Behind exactly one ALB set 1. Too high lets clients fake their IP.
  trustProxy: z.coerce.number().int().min(0).max(5).default(0),
  logLevel: z.string().default('info'),

  // PostgreSQL & Vector Store (+ optional Read Replica for OLAP/vector reads & PgBouncer)
  databaseUrl: z.string().default('postgresql://postgres:postgres@localhost:5432/dsa_intelligence'),
  databaseReadUrl: z.string().optional().default(''),
  pgPoolMax: z.coerce.number().int().positive().default(15),
  // In AWS the database is given in parts and the password is read from a file on every new connection,
  // so an RDS password rotation needs no restart. When DB_HOST is set these win over DATABASE_URL.
  dbHost: z.string().optional(),
  dbPort: z.coerce.number().int().positive().default(5432),
  dbName: z.string().default('dsa_intelligence'),
  dbUser: z.string().optional(),
  dbPasswordFile: z.string().optional(),
  dbSsl: z.enum(['disable', 'require']).default('disable'),
  vectorStoreBackend: z
    .enum(['pgvector'], {
      errorMap: () => ({
        message: 'VECTOR_STORE_BACKEND must be "pgvector" (PostgreSQL + pgvector is the only supported vector store)',
      }),
    })
    .default('pgvector'),

  // LLM Provider Configuration
  llmProvider: z.enum(['gemini', 'openai-compatible']).default('gemini'),
  geminiApiKeys: z.array(z.string()).default([]),
  // Vertex AI: call Gemini with the runtime's Google identity (Cloud Run service account / ADC) instead of a key.
  useVertexAi: z.boolean().default(false),
  vertexProject: z.string().optional(),
  vertexLocation: z.string().default('global'),
  // Gemini API (key) version. v1beta serves preview models as well as GA ones.
  geminiApiVersion: z.string().default('v1beta'),
  // Embeddings may need another location: the SDK sends gemini-embedding-001 to :embedContent, which is not
  // served from 'global'. Empty = same as vertexLocation.
  vertexEmbeddingLocation: z.string().optional(),
  // Gemini 3 thinking level (MINIMAL | LOW | MEDIUM | HIGH); empty = model default.
  llmThinkingLevel: z.enum(['', 'MINIMAL', 'LOW', 'MEDIUM', 'HIGH']).default('LOW'),
  geminiModel: z.string().default('gemini-2.5-flash'),
  geminiProModel: z.string().default('gemini-2.5-flash'),
  geminiEliteModel: z.string().default('gemini-2.5-pro'),
  geminiFallbackModel: z.string().default('gemini-3-flash-preview'),
  llmTimeoutMs: z.coerce.number().int().positive().default(18000),
  llmMaxRetries: z.coerce.number().int().min(1).max(6).default(3),
  maxTokenBudget: z.coerce.number().int().positive().default(12000),
  maxModelCalls: z.coerce.number().int().positive().default(10),
  recursionLimit: z.coerce.number().int().positive().default(15),
  // The local (stdio) MCP server has no login. Set this to your user id so its personal tools
  // (your notes, past solutions, learning profile) work from your editor.
  mcpUserId: z.string().max(120).optional(),

  // Optional OpenAI-compatible fallback
  openaiCompatibleBaseUrl: z.string().optional().default(''),
  openaiCompatibleApiKey: z.string().optional().default(''),
  openaiCompatibleModel: z.string().optional().default(''),

  // Embedding Configuration
  embeddingProvider: z.enum(['gemini', 'local-hash']).default('gemini'),
  embeddingModel: z.string().default('gemini-embedding-001'),
  embeddingModelVersion: z.string().default('v1'),
  embeddingDimension: z.coerce.number().int().positive().default(768),
  embeddingBatchSize: z.coerce.number().int().positive().default(5),
  embeddingBatchDelayMs: z.coerce.number().int().min(0).default(1500),

  // Retrieval & Hybrid Search Configuration
  retrievalDenseTopK: z.coerce.number().int().positive().default(12),
  retrievalLexicalTopK: z.coerce.number().int().positive().default(12),
  retrievalRrfK: z.coerce.number().int().positive().default(60),
  retrievalCandidateLimit: z.coerce.number().int().positive().default(20),
  retrievalMinSimilarity: z.coerce.number().min(0).max(1).default(0.2),
  retrievalFinalTopK: z.coerce.number().int().positive().default(6),
  retrievalMaxContextChars: z.coerce.number().int().positive().default(12000),
  enableRerank: z.boolean().default(true),
  enableParentExpansion: z.boolean().default(true),

  // Code Execution Sandbox (disabled | docker | remote)
  sandboxMode: z.enum(['disabled', 'docker', 'remote']).default('disabled'),
  sandboxRemoteUrl: z.string().optional().default(''),
  sandboxRemoteToken: z.string().optional().default(''),
  sandboxTimeoutMs: z.coerce.number().int().positive().default(5000),
  sandboxMemoryMb: z.coerce.number().int().positive().default(128),
  sandboxCpuLimit: z.string().default('0.5'),
  sandboxPidsLimit: z.coerce.number().int().positive().default(32),
  sandboxMaxOutputBytes: z.coerce.number().int().positive().default(32768),

  // Queue & Cache (Optional AWS SQS + Redis)
  redisUrl: z.string().optional().default(''),
  sqsQueueUrl: z.string().optional().default(''),
  awsRegion: z.string().default('us-east-1'),

  // Auth, RBAC, CORS & Rate Limiting
  authMode: z.enum(['optional', 'required']).default('required'),
  jwtAlgorithm: z.enum(['HS256', 'RS256']).default('HS256'),
  jwtSecret: z.string().min(16).default('dev-insecure-change-me-32-chars-minimum!'),
  jwtPrivateKey: z.string().optional().default(''),
  jwtPublicKey: z.string().optional().default(''),
  jwtKeyId: z.string().default('dsa-key-1'),
  jwtExpiresInSeconds: z.coerce.number().int().positive().default(86400),
  refreshTokenExpiresInSeconds: z.coerce.number().int().positive().default(14 * 86400),
  metricsToken: z.string().optional().default(''),
  workerRunsSweeper: z.boolean().default(false),
  apiRunsSweeper: z.boolean().default(true),
  adminStepUpSeconds: z.coerce.number().int().min(0).default(0),
  defaultAdminEmail: z.string().optional().default(''),
  defaultAdminPassword: z.string().optional().default(''),
  corsOrigins: z.array(z.string()).default([]),
  apiAuthRequired: z.boolean().default(false),
  apiAuthKeys: z.array(z.string()).default([]),
  rateLimitWindowMs: z.coerce.number().int().positive().default(60000),
  rateLimitMaxRequests: z.coerce.number().int().positive().default(300),
  requestBodyLimit: z.string().default('4mb'),
  semanticCacheSimilarityThreshold: z.coerce.number().min(0.5).max(1).default(0.94),
  semanticCacheTtlSeconds: z.coerce.number().int().positive().default(600),

  // Subscription Billing (Demo sandbox, Razorpay Virtual Sandbox, Razorpay live, or Stripe adapter)
  billingMode: z.enum(['demo', 'razorpay_sandbox', 'razorpay', 'stripe']).default('demo'),
  razorpayApiBase: z.string().default('https://razorpay-mock-api.mock.beeceptor.com'),
  razorpayKeyId: z.string().optional().default(''),
  razorpayKeySecret: z.string().optional().default(''),
  razorpayWebhookSecret: z.string().optional().default(''),
  stripeSecretKey: z.string().optional().default(''),
  stripeWebhookSecret: z.string().optional().default(''),
  stripePriceProMonthly: z.string().optional().default(''),
  stripePriceProAnnual: z.string().optional().default(''),
  stripePriceEliteMonthly: z.string().optional().default(''),
  stripePriceEliteAnnual: z.string().optional().default(''),
  appBaseUrl: z.string().default('http://127.0.0.1:3000'),
});

function parseList(raw) {
  return (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadConfig(env = process.env) {
  const parsed = ConfigSchema.parse({
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    trustProxy: env.TRUST_PROXY,
    logLevel: env.LOG_LEVEL,

    databaseUrl: env.DATABASE_URL,
    databaseReadUrl: env.DATABASE_READ_URL || '',
    pgPoolMax: env.PG_POOL_MAX,
    dbHost: env.DB_HOST || undefined,
    dbPort: env.DB_PORT,
    dbName: env.DB_NAME,
    dbUser: env.DB_USER,
    dbPasswordFile: env.DB_PASSWORD_FILE,
    dbSsl: env.DB_SSL,
    vectorStoreBackend: env.VECTOR_STORE_BACKEND,

    llmProvider: env.LLM_PROVIDER,
    geminiApiKeys: parseList(env.GEMINI_API_KEY),
    useVertexAi: String(env.GOOGLE_GENAI_USE_VERTEXAI || '').toLowerCase() === 'true',
    vertexProject: env.GOOGLE_CLOUD_PROJECT || undefined,
    vertexLocation: env.GOOGLE_CLOUD_LOCATION || undefined,
    geminiApiVersion: env.GEMINI_API_VERSION || undefined,
    vertexEmbeddingLocation: env.VERTEX_EMBEDDING_LOCATION || undefined,
    llmThinkingLevel: env.LLM_THINKING_LEVEL,
    geminiModel: env.GEMINI_MODEL,
    geminiProModel: env.GEMINI_PRO_MODEL || env.GEMINI_MODEL,
    geminiEliteModel: env.GEMINI_ELITE_MODEL,
    geminiFallbackModel: env.GEMINI_FALLBACK_MODEL,
    llmTimeoutMs: env.LLM_TIMEOUT_MS,
    llmMaxRetries: env.LLM_MAX_RETRIES,
    maxTokenBudget: env.MAX_TOKEN_BUDGET,
    maxModelCalls: env.MAX_MODEL_CALLS,
    recursionLimit: env.LANGGRAPH_RECURSION_LIMIT,
    mcpUserId: env.MCP_USER_ID || undefined,

    openaiCompatibleBaseUrl: env.OPENAI_COMPATIBLE_BASE_URL,
    openaiCompatibleApiKey: env.OPENAI_COMPATIBLE_API_KEY,
    openaiCompatibleModel: env.OPENAI_COMPATIBLE_MODEL,

    embeddingProvider: env.EMBEDDING_PROVIDER,
    embeddingModel: env.GEMINI_EMBEDDING_MODEL,
    embeddingModelVersion: env.EMBEDDING_MODEL_VERSION,
    embeddingDimension: env.EMBEDDING_DIMENSION,
    embeddingBatchSize: env.EMBEDDING_BATCH_SIZE,
    embeddingBatchDelayMs: env.EMBEDDING_BATCH_DELAY_MS,

    retrievalDenseTopK: env.RETRIEVAL_DENSE_TOP_K,
    retrievalLexicalTopK: env.RETRIEVAL_LEXICAL_TOP_K,
    retrievalRrfK: env.RETRIEVAL_RRF_K,
    retrievalCandidateLimit: env.RETRIEVAL_CANDIDATE_LIMIT,
    retrievalMinSimilarity: env.RETRIEVAL_MIN_SIMILARITY,
    retrievalFinalTopK: env.RETRIEVAL_FINAL_TOP_K,
    retrievalMaxContextChars: env.RETRIEVAL_MAX_CONTEXT_CHARS,
    enableRerank: env.ENABLE_RERANK !== 'false',
    enableParentExpansion: env.ENABLE_PARENT_EXPANSION !== 'false',

    sandboxMode: env.SANDBOX_MODE,
    sandboxRemoteUrl: env.SANDBOX_REMOTE_URL || '',
    sandboxRemoteToken: env.SANDBOX_REMOTE_TOKEN || '',
    sandboxTimeoutMs: env.SANDBOX_TIMEOUT_MS,
    sandboxMemoryMb: env.SANDBOX_MEMORY_MB,
    sandboxCpuLimit: env.SANDBOX_CPU_LIMIT,
    sandboxPidsLimit: env.SANDBOX_PIDS_LIMIT,
    sandboxMaxOutputBytes: env.SANDBOX_MAX_OUTPUT_BYTES,

    redisUrl: env.REDIS_URL,
    sqsQueueUrl: env.SQS_QUEUE_URL,
    awsRegion: env.AWS_REGION,

    authMode: env.AUTH_MODE || 'required',
    jwtAlgorithm: env.JWT_ALGORITHM === 'RS256' ? 'RS256' : 'HS256',
    jwtSecret: env.JWT_SECRET,
    jwtPrivateKey: env.JWT_PRIVATE_KEY ? env.JWT_PRIVATE_KEY.replace(/\\n/g, '\n') : '',
    jwtPublicKey: env.JWT_PUBLIC_KEY ? env.JWT_PUBLIC_KEY.replace(/\\n/g, '\n') : '',
    jwtKeyId: env.JWT_KEY_ID || 'dsa-key-1',
    jwtExpiresInSeconds: env.JWT_EXPIRES_IN_SECONDS,
    refreshTokenExpiresInSeconds: env.REFRESH_TOKEN_EXPIRES_IN_SECONDS,
    metricsToken: env.METRICS_TOKEN || '',
    workerRunsSweeper: String(env.WORKER_RUNS_SWEEPER || '').toLowerCase() === 'true',
    apiRunsSweeper: String(env.API_RUNS_SWEEPER ?? 'true').toLowerCase() !== 'false',
    adminStepUpSeconds: env.ADMIN_STEP_UP_SECONDS ?? 0,
    defaultAdminEmail: env.DEFAULT_ADMIN_EMAIL,
    defaultAdminPassword: env.DEFAULT_ADMIN_PASSWORD,
    corsOrigins: parseList(env.CORS_ORIGINS),
    apiAuthRequired: env.API_AUTH_REQUIRED === 'true',
    apiAuthKeys: parseList(env.API_AUTH_KEYS),
    rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
    rateLimitMaxRequests: env.RATE_LIMIT_MAX_REQUESTS,
    requestBodyLimit: env.REQUEST_BODY_LIMIT,
    semanticCacheSimilarityThreshold: env.SEMANTIC_CACHE_THRESHOLD,
    semanticCacheTtlSeconds: env.SEMANTIC_CACHE_TTL_SECONDS,

    billingMode: env.BILLING_MODE,
    razorpayApiBase: env.RAZORPAY_API_BASE || undefined,
    razorpayKeyId: env.RAZORPAY_KEY_ID || '',
    razorpayKeySecret: env.RAZORPAY_KEY_SECRET || '',
    razorpayWebhookSecret: env.RAZORPAY_WEBHOOK_SECRET || '',
    stripeSecretKey: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    stripePriceProMonthly: env.STRIPE_PRICE_PRO_MONTHLY,
    stripePriceProAnnual: env.STRIPE_PRICE_PRO_ANNUAL,
    stripePriceEliteMonthly: env.STRIPE_PRICE_ELITE_MONTHLY,
    stripePriceEliteAnnual: env.STRIPE_PRICE_ELITE_ANNUAL,
    appBaseUrl: env.APP_BASE_URL,
  });

  if (parsed.nodeEnv === 'production') {
    // Every example/placeholder value that ships in this repo (code default, .env examples,
    // Terraform secret template) plus common placeholder words. HS256 needs >= 32 bytes.
    const MIN_PROD_JWT_SECRET_LENGTH = 32;
    const knownExampleSecrets = new Set([
      'dev-insecure-change-me-32-chars-minimum!',
      'replace-with-strong-32-char-random-secret-in-prod',
      'audit-only-32-byte-strong-test-secret-0123456789',
      'replace_with_strong_random_secret',
    ]);
    const placeholderPattern = /replace|change[-_ ]?me|placeholder|insecure|example|your[-_ ]?secret/i;
    const secret = env.JWT_SECRET ? String(env.JWT_SECRET) : '';
    if (
      !secret ||
      secret.length < MIN_PROD_JWT_SECRET_LENGTH ||
      knownExampleSecrets.has(secret.toLowerCase()) ||
      placeholderPattern.test(secret)
    ) {
      throw new Error(
        `SECURITY_CONFIG_ERROR: A strong, random JWT_SECRET of at least ${MIN_PROD_JWT_SECRET_LENGTH} characters ` +
          '(not an example or placeholder value) is required when NODE_ENV=production.'
      );
    }
  }

  if (parsed.useVertexAi && !parsed.vertexProject) {
    throw new Error('GOOGLE_GENAI_USE_VERTEXAI=true needs GOOGLE_CLOUD_PROJECT (the GCP project that runs Vertex AI).');
  }
  // True when the app can call a model at all: a Gemini API key, or Vertex AI.
  parsed.llmAvailable = parsed.useVertexAi || parsed.geminiApiKeys.length > 0;

  // Test runs must never touch the development database or Redis DB 0, even when .env.test is missing.
  const isTestRun = Boolean(env.NODE_TEST_CONTEXT);
  const dbName = (() => {
    if (env.DB_HOST) return parsed.dbName;
    try {
      return new URL(env.DATABASE_URL || '').pathname.slice(1);
    } catch {
      return '';
    }
  })();
  parsed.testDatabaseBlocked = isTestRun && !dbName.endsWith('_test');
  if (isTestRun && parsed.redisUrl) {
    const redisDb = (() => {
      try {
        return Number(new URL(parsed.redisUrl).pathname.slice(1) || 0);
      } catch {
        return 0;
      }
    })();
    if (!redisDb) parsed.redisUrl = '';
  }

  return Object.freeze(parsed);
}

export const config = loadConfig();
export default config;
