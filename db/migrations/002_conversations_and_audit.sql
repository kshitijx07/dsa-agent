-- 1. Conversations & Multi-Turn Persistence
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'anonymous',
  title TEXT NOT NULL DEFAULT 'DSA Session',
  mode TEXT NOT NULL DEFAULT 'standard', -- 'standard', 'hint_first', 'debug'
  preferred_language TEXT NOT NULL DEFAULT 'python',
  summary TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_turns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  trace_id TEXT NOT NULL,
  role TEXT NOT NULL, -- 'user', 'assistant'
  content TEXT NOT NULL,
  intent TEXT,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_turns_conversation ON conversation_turns (conversation_id, created_at ASC);

-- 2. LangGraph PostgreSQL Checkpoints
CREATE TABLE IF NOT EXISTS langgraph_checkpoints (
  thread_id TEXT NOT NULL,
  checkpoint_ns TEXT NOT NULL DEFAULT '',
  checkpoint_id TEXT NOT NULL,
  parent_checkpoint_id TEXT,
  state_payload JSONB NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
);

CREATE INDEX IF NOT EXISTS idx_lg_checkpoints_latest ON langgraph_checkpoints (thread_id, checkpoint_ns, created_at DESC);

-- 3. Audit Log for Agent, Tool, MCP, and Code Execution Actions
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trace_id TEXT NOT NULL,
  actor TEXT NOT NULL, -- 'API', 'MCP_Server', 'LangGraph', 'Sandbox', 'Ingestion'
  agent_or_tool TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUCCESS',
  duration_ms INT NOT NULL DEFAULT 0,
  token_usage INT NOT NULL DEFAULT 0,
  input_preview TEXT,
  output_preview TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_trace ON audit_logs (trace_id, created_at DESC);

-- 4. DSA Problem Catalog (Seeded + Codeforces / Authorized Problems + Deterministic Test Cases)
CREATE TABLE IF NOT EXISTS dsa_problems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_key TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  source_platform TEXT NOT NULL DEFAULT 'curated', -- 'curated', 'codeforces', 'external_url'
  source_url TEXT,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  rating INT,
  topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  statement TEXT NOT NULL,
  constraints_text TEXT NOT NULL DEFAULT '',
  hints JSONB NOT NULL DEFAULT '[]'::jsonb,
  test_cases JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Evaluation Runs Storage
CREATE TABLE IF NOT EXISTS evaluation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_name TEXT NOT NULL,
  retrieval_mode TEXT NOT NULL,
  metrics JSONB NOT NULL,
  details JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
