-- Migration 013: Complete RLS, Shared vs Private HNSW Split, Leaderboard MV, FinOps cached_tokens & Remote MCP Tokens
-- All statements are idempotent so repeated runs succeed cleanly.

-- 1. Complete PostgreSQL RLS on chunks and conversation_turns (join-scoped via parent ownership)
ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS chunks_tenant_isolation ON chunks;
CREATE POLICY chunks_tenant_isolation ON chunks
  USING (
    COALESCE(current_setting('app.enforce_rls', true), 'off') <> 'on'
    OR COALESCE(current_setting('app.current_role', true), 'user') = 'admin'
    OR EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = chunks.document_id
        AND app_tenant_allows(d.owner_user_id, d.visibility = 'shared')
    )
  )
  WITH CHECK (
    COALESCE(current_setting('app.enforce_rls', true), 'off') <> 'on'
    OR COALESCE(current_setting('app.current_role', true), 'user') = 'admin'
    OR EXISTS (
      SELECT 1 FROM documents d
      WHERE d.id = chunks.document_id
        AND app_tenant_allows(d.owner_user_id, false)
    )
  );

ALTER TABLE conversation_turns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conversation_turns_tenant_isolation ON conversation_turns;
CREATE POLICY conversation_turns_tenant_isolation ON conversation_turns
  USING (
    COALESCE(current_setting('app.enforce_rls', true), 'off') <> 'on'
    OR COALESCE(current_setting('app.current_role', true), 'user') = 'admin'
    OR EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = conversation_turns.conversation_id
        AND app_tenant_allows(c.user_id, false)
    )
  )
  WITH CHECK (
    COALESCE(current_setting('app.enforce_rls', true), 'off') <> 'on'
    OR COALESCE(current_setting('app.current_role', true), 'user') = 'admin'
    OR EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = conversation_turns.conversation_id
        AND app_tenant_allows(c.user_id, false)
    )
  );

-- 2. Partial HNSW Vector Indexes Separating Shared Textbook vs Private User Vectors
ALTER TABLE chunks ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'shared';

UPDATE chunks c
SET visibility = COALESCE(d.visibility, 'shared')
FROM documents d
WHERE c.document_id = d.id AND c.visibility IS DISTINCT FROM COALESCE(d.visibility, 'shared');

CREATE OR REPLACE FUNCTION sync_chunk_visibility_from_document() RETURNS trigger AS $$
BEGIN
  SELECT COALESCE(d.visibility, 'shared') INTO NEW.visibility
  FROM documents d WHERE d.id = NEW.document_id;
  IF NEW.visibility IS NULL THEN
    NEW.visibility := 'shared';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_chunks_sync_visibility ON chunks;
CREATE TRIGGER trg_chunks_sync_visibility
  BEFORE INSERT OR UPDATE OF document_id ON chunks
  FOR EACH ROW EXECUTE FUNCTION sync_chunk_visibility_from_document();

CREATE INDEX IF NOT EXISTS idx_chunks_embedding_shared_hnsw
  ON chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64)
  WHERE visibility = 'shared';

CREATE INDEX IF NOT EXISTS idx_chunks_embedding_private_hnsw
  ON chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64)
  WHERE visibility = 'private';

-- 3. Track Gemini prompt-cache hits inside FinOps usage ledger
ALTER TABLE ai_usage_ledger ADD COLUMN IF NOT EXISTS cached_tokens INT NOT NULL DEFAULT 0;

-- 4. Scoped Personal Access Tokens for Streamable HTTP Remote MCP (decoupled from browser sessions)
CREATE TABLE IF NOT EXISTS mcp_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT ARRAY['mcp:read']::TEXT[],
  rate_limit_per_min INT NOT NULL DEFAULT 60,
  last_used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mcp_tokens_user ON mcp_tokens (user_id, created_at DESC);

-- 5. Global Leaderboard Materialized View (students only; staff strictly excluded)
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_leaderboard_rankings AS
SELECT
  u.id AS user_id,
  COALESCE(NULLIF(TRIM(u.display_handle), ''), u.name) AS display_handle,
  u.xp_total,
  u.streak_days,
  u.longest_streak,
  u.target_company_slug,
  COALESCE(s.plan_tier, 'free') AS plan_tier,
  ROW_NUMBER() OVER (ORDER BY u.xp_total DESC, u.streak_days DESC, u.created_at ASC) AS rank_position,
  NOW() AS refreshed_at
FROM users u
LEFT JOIN subscriptions s ON s.user_id = u.id
WHERE u.role = 'user'
  AND u.is_active = TRUE
  AND u.show_on_leaderboard = TRUE
WITH DATA;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_leaderboard_rankings_user
  ON mv_leaderboard_rankings (user_id);
