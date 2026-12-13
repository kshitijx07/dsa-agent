-- Migration 006: Tenant-scoped Private Notes RAG, Long-Term Learner Memory & Spaced Repetition, and Semantic Cache

-- 1. User-scoped Bring Your Own Notes (BYON) visibility & ownership columns on documents
ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS owner_user_id TEXT;

ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'shared';

CREATE INDEX IF NOT EXISTS idx_documents_visibility_owner
  ON documents (visibility, owner_user_id, is_deleted);

-- 2. Long-Term Learner Memory + Spaced Repetition Scheduler (SM-2)
CREATE TABLE IF NOT EXISTS learner_topic_memory (
  user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  successes INT NOT NULL DEFAULT 0,
  accuracy FLOAT NOT NULL DEFAULT 0,
  recurring_bugs JSONB NOT NULL DEFAULT '[]'::jsonb,
  bug_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  ease_factor FLOAT NOT NULL DEFAULT 2.5,
  interval_days INT NOT NULL DEFAULT 1,
  repetitions INT NOT NULL DEFAULT 0,
  last_quality INT NOT NULL DEFAULT 3,
  next_review_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_practiced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, topic)
);

CREATE INDEX IF NOT EXISTS idx_learner_memory_due
  ON learner_topic_memory (user_id, next_review_at ASC);

-- 3. Semantic Cache (768-dim pgvector query similarity cache, tenant/mode scoped)
CREATE TABLE IF NOT EXISTS semantic_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cache_key TEXT UNIQUE NOT NULL,
  scope_key TEXT NOT NULL DEFAULT 'shared',
  query_text TEXT NOT NULL,
  embedding vector(768) NOT NULL,
  response_payload JSONB NOT NULL,
  hit_count INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_semantic_cache_embedding_hnsw
  ON semantic_cache USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_semantic_cache_scope_exp
  ON semantic_cache (scope_key, expires_at DESC);
