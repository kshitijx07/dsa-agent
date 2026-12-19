-- Migration 012: Production System Design, Scaling, AI FinOps, Governance & Security Hardening
-- All statements are idempotent so repeated runs succeed cleanly.

-- 1. AI Token & Cost Accounting Ledger (exact micro-USD integers; zero float drift)
CREATE TABLE IF NOT EXISTS ai_usage_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trace_id TEXT,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  plan_tier TEXT NOT NULL DEFAULT 'free',
  provider TEXT NOT NULL DEFAULT 'gemini',
  model TEXT NOT NULL,
  node_name TEXT NOT NULL DEFAULT 'general',
  input_tokens INT NOT NULL DEFAULT 0,
  output_tokens INT NOT NULL DEFAULT 0,
  total_tokens INT NOT NULL DEFAULT 0,
  estimated_cost_usd_micros BIGINT NOT NULL DEFAULT 0,
  latency_ms INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok', -- 'ok' | 'error' | 'timeout'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_created_plan ON ai_usage_ledger (created_at DESC, plan_tier);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage_ledger (user_id, created_at DESC);

-- 2. Transactional Outbox Pattern + Dead-Letter Queue
CREATE TABLE IF NOT EXISTS outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL, -- 'xp_award' | 'plan_changed' | 'audit_export' | 'webhook_replay' | 'notification'
  aggregate_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'dead_letter')),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  locked_at TIMESTAMPTZ,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox_events (status, next_retry_at ASC) WHERE status IN ('pending', 'processing');

-- 3. Payment Webhook Dead-Letter Queue (prevents dropped Stripe/Razorpay events)
CREATE TABLE IF NOT EXISTS webhook_dlq (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL, -- 'stripe' | 'razorpay'
  event_id TEXT,
  event_type TEXT,
  headers_redacted JSONB NOT NULL DEFAULT '{}'::jsonb,
  raw_body TEXT NOT NULL,
  error_message TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'failed' CHECK (status IN ('failed', 'replayed', 'ignored')),
  replayed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_dlq_status ON webhook_dlq (status, created_at DESC);

-- 4. Immutable Hash-Chained Admin & Governance Audit Trail
CREATE TABLE IF NOT EXISTS admin_audit_trail (
  seq BIGSERIAL PRIMARY KEY,
  id UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  before_state JSONB,
  after_state JSONB,
  ip_address TEXT,
  trace_id TEXT,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_trail_created ON admin_audit_trail (created_at DESC);

CREATE OR REPLACE FUNCTION prevent_admin_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_AUDIT_LOG: admin_audit_trail rows cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_admin_audit_immutable ON admin_audit_trail;
CREATE TRIGGER trg_admin_audit_immutable
  BEFORE UPDATE OR DELETE ON admin_audit_trail
  FOR EACH ROW EXECUTE FUNCTION prevent_admin_audit_mutation();

-- 5. Runtime Feature Flags / Kill Switches (zero-redeploy incident response)
CREATE TABLE IF NOT EXISTS system_feature_flags (
  flag_key TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT NOT NULL DEFAULT '',
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO system_feature_flags (flag_key, enabled, description) VALUES
  ('vision_enabled', TRUE, 'Multimodal image uploads & vision extraction in Chat Studio'),
  ('sandbox_enabled', TRUE, 'Code execution validation endpoints'),
  ('advisor_enabled', TRUE, 'Company Preparation Guide LangGraph Agent'),
  ('semantic_cache_enabled', TRUE, 'Tenant-scoped pgvector/memory semantic cache lookups'),
  ('new_signups_enabled', TRUE, 'Allow public account registration (/auth/register)'),
  ('maintenance_mode', FALSE, 'Block non-admin mutating requests during incidents/upgrades')
ON CONFLICT (flag_key) DO NOTHING;

-- 6. Rotating Refresh Tokens with Family Reuse Detection (RFC 9700 / OWASP)
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_hash TEXT,
  user_agent TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active ON refresh_tokens (user_id, expires_at DESC) WHERE revoked_at IS NULL;

-- 7. B2B Multi-Organization Tenancy Foundation (colleges, bootcamps, cohorts)
CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  plan_tier TEXT NOT NULL DEFAULT 'elite' CHECK (plan_tier IN ('free', 'pro', 'elite')),
  seat_limit INT NOT NULL DEFAULT 50,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS org_memberships (
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_role TEXT NOT NULL DEFAULT 'student' CHECK (org_role IN ('owner', 'mentor', 'student')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, user_id)
);

-- 8. PostgreSQL Row-Level Security (RLS) Defense-in-Depth (expand-contract safe)
-- Activated strictly inside withTenantTransaction() (SET LOCAL app.enforce_rls = 'on'),
-- so existing non-RLS queries remain 100% compatible while tenant-scoped reads/writes
-- get engine-enforced isolation even against buggy SQL WHERE clauses.
CREATE OR REPLACE FUNCTION app_tenant_allows(row_owner TEXT, allow_shared BOOLEAN DEFAULT FALSE)
RETURNS BOOLEAN AS $$
BEGIN
  IF COALESCE(current_setting('app.enforce_rls', true), 'off') <> 'on' THEN
    RETURN TRUE;
  END IF;
  IF COALESCE(current_setting('app.current_role', true), 'user') = 'admin' THEN
    RETURN TRUE;
  END IF;
  IF allow_shared AND row_owner IS NULL THEN
    RETURN TRUE;
  END IF;
  RETURN row_owner IS NOT NULL AND row_owner = current_setting('app.current_user_id', true);
END;
$$ LANGUAGE plpgsql STABLE;

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS documents_tenant_isolation ON documents;
CREATE POLICY documents_tenant_isolation ON documents
  USING (app_tenant_allows(owner_user_id, visibility = 'shared'))
  WITH CHECK (app_tenant_allows(owner_user_id, false));

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conversations_tenant_isolation ON conversations;
CREATE POLICY conversations_tenant_isolation ON conversations
  USING (app_tenant_allows(user_id, false))
  WITH CHECK (app_tenant_allows(user_id, false));

ALTER TABLE user_company_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_progress_tenant_isolation ON user_company_progress;
CREATE POLICY company_progress_tenant_isolation ON user_company_progress
  USING (app_tenant_allows(user_id::text, false))
  WITH CHECK (app_tenant_allows(user_id::text, false));

ALTER TABLE learner_topic_memory ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS learner_memory_tenant_isolation ON learner_topic_memory;
CREATE POLICY learner_memory_tenant_isolation ON learner_topic_memory
  USING (app_tenant_allows(user_id, false))
  WITH CHECK (app_tenant_allows(user_id, false));
