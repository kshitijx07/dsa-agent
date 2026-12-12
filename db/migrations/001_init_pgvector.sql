-- Enable pgvector and pgcrypto extensions
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Registered knowledge sources (PDFs, Markdown, Codeforces API, authorized URLs)
CREATE TABLE IF NOT EXISTS sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL, -- 'pdf', 'markdown', 'codeforces', 'url', 'curated'
  connector_type TEXT NOT NULL,
  uri TEXT NOT NULL,
  license TEXT NOT NULL DEFAULT 'unspecified',
  attribution TEXT NOT NULL DEFAULT '',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active', -- 'active', 'paused', 'disabled'
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Ingested documents with versioning, hashing & soft deletion
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  external_id TEXT NOT NULL,
  title TEXT NOT NULL,
  doc_type TEXT NOT NULL DEFAULT 'concept', -- 'textbook', 'code', 'problem', 'note'
  content_hash TEXT NOT NULL,
  version INT NOT NULL DEFAULT 1,
  language TEXT, -- 'cpp', 'java', 'python', 'javascript', 'agnostic'
  difficulty TEXT, -- 'easy', 'medium', 'hard', or rating string
  topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_url TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_id, external_id)
);

CREATE INDEX IF NOT EXISTS idx_documents_topics ON documents USING GIN (topics);
CREATE INDEX IF NOT EXISTS idx_documents_metadata ON documents USING GIN (metadata);
CREATE INDEX IF NOT EXISTS idx_documents_active ON documents (is_deleted, doc_type, language, difficulty);

-- 3. Parent sections for hierarchical parent-child context expansion
CREATE TABLE IF NOT EXISTS parent_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  section_key TEXT NOT NULL,
  heading TEXT NOT NULL DEFAULT '',
  section_order INT NOT NULL DEFAULT 0,
  page_start INT,
  page_end INT,
  content TEXT NOT NULL,
  token_count INT NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, section_key)
);

-- 4. Child chunks with 768-dim pgvector embeddings + PostgreSQL Full-Text Search (tsvector)
CREATE TABLE IF NOT EXISTS chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  parent_section_id UUID REFERENCES parent_sections(id) ON DELETE SET NULL,
  chunk_key TEXT NOT NULL,
  chunk_index INT NOT NULL,
  chunk_type TEXT NOT NULL DEFAULT 'prose', -- 'prose', 'code', 'table', 'pseudocode', 'problem'
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  token_count INT NOT NULL DEFAULT 0,
  embedding_model TEXT NOT NULL,
  embedding_model_version TEXT NOT NULL DEFAULT 'v1',
  embedding_dim INT NOT NULL DEFAULT 768,
  embedding vector(768) NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(content, ''))) STORED,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, chunk_key),
  CONSTRAINT chk_embedding_dim_768 CHECK (embedding_dim = 768)
);

-- HNSW cosine distance index for fast dense ANN search + GIN index for sparse lexical search
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
  ON chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
CREATE INDEX IF NOT EXISTS idx_chunks_tsv_gin ON chunks USING GIN (tsv);
CREATE INDEX IF NOT EXISTS idx_chunks_metadata_gin ON chunks USING GIN (metadata);
CREATE INDEX IF NOT EXISTS idx_chunks_active ON chunks (is_deleted, embedding_model, chunk_type);

-- 5. Sync checkpoints for incremental synchronization
CREATE TABLE IF NOT EXISTS sync_checkpoints (
  source_id UUID PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  cursor_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_hash TEXT,
  items_processed INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Observable ingestion job lifecycle tracking
CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID REFERENCES sources(id) ON DELETE SET NULL,
  job_type TEXT NOT NULL DEFAULT 'sync', -- 'full', 'incremental', 'migration', 'upload'
  status TEXT NOT NULL DEFAULT 'queued', -- 'queued', 'extracting', 'chunking', 'embedding', 'indexing', 'completed', 'failed'
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  attempts INT NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_status ON ingestion_jobs (status, created_at DESC);
