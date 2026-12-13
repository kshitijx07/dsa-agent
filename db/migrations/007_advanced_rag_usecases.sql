-- Migration 007: Problem statement semantic embeddings for "Problems Like This" similarity recommender
ALTER TABLE dsa_problems
  ADD COLUMN IF NOT EXISTS statement_embedding vector(768);

CREATE INDEX IF NOT EXISTS idx_dsa_problems_embedding_hnsw
  ON dsa_problems USING hnsw (statement_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
