import crypto from 'node:crypto';
import { query as pgQuery } from '../db/pool.js';

export const VALID_MCP_SCOPES = Object.freeze(['mcp:read', 'mcp:coach', 'mcp:private_notes']);

const TOOL_REQUIRED_SCOPE = Object.freeze({
  query_dsa_knowledge_base: 'mcp:read',
  search_dsa_problems: 'mcp:read',
  get_problem_context: 'mcp:read',
  analyze_algorithm_complexity: 'mcp:read',
  analyze_code: 'mcp:read',
  generate_progressive_hints: 'mcp:read',
  validate_solution: 'mcp:read',
  brief_me_on_problem: 'mcp:read',
  get_company_prep_guide: 'mcp:read',
  get_cheat_sheet: 'mcp:read',
  advise_company_prep: 'mcp:coach',
  coach_my_attempt: 'mcp:coach',
  build_my_revision_pack: 'mcp:coach',
  find_my_past_solutions: 'mcp:private_notes',
  search_my_notes: 'mcp:private_notes',
  find_my_similar_mistakes: 'mcp:private_notes',
  get_my_learning_profile: 'mcp:private_notes',
});

export function requiredScopeForTool(toolName) {
  return TOOL_REQUIRED_SCOPE[String(toolName || '')] || 'mcp:read';
}

export function hashMcpToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || ''), 'utf8').digest('hex');
}

/**
 * Scoped Personal Access Token manager for Streamable HTTP Remote MCP (/api/v1/mcp/http).
 * Tokens are stored exclusively as SHA-256 hashes, scoped per capability, revocable,
 * and completely decoupled from browser JWT sessions.
 */
export class McpTokenService {
  constructor(deps = {}) {
    this.dbQuery = deps.dbQuery || pgQuery;
  }

  async createToken({ userId, name = 'IDE Token', scopes = ['mcp:read'], expiresInDays = 30 }) {
    const cleanName = String(name || '').trim().slice(0, 80);
    if (cleanName.length < 2) {
      throw Object.assign(new Error('Token name must be at least 2 characters.'), { statusCode: 400 });
    }
    const cleanScopes = Array.from(new Set((Array.isArray(scopes) ? scopes : []).filter((s) => VALID_MCP_SCOPES.includes(s))));
    if (cleanScopes.length === 0) {
      throw Object.assign(new Error(`At least one valid scope is required (${VALID_MCP_SCOPES.join(', ')}).`), { statusCode: 400 });
    }
    const days = Math.max(1, Math.min(365, Number(expiresInDays) || 30));
    const rawToken = `dsa_mcp_${crypto.randomBytes(24).toString('base64url')}`;
    const tokenPrefix = rawToken.slice(0, 14);
    const tokenHash = hashMcpToken(rawToken);
    const expiresAt = new Date(Date.now() + days * 86400 * 1000).toISOString();

    const res = await this.dbQuery(
      `INSERT INTO mcp_tokens (user_id, name, token_prefix, token_hash, scopes, expires_at)
       VALUES ($1, $2, $3, $4, $5::text[], $6)
       RETURNING id, name, token_prefix AS "tokenPrefix", scopes, expires_at AS "expiresAt", created_at AS "createdAt"`,
      [userId, cleanName, tokenPrefix, tokenHash, cleanScopes, expiresAt]
    );
    return { token: rawToken, record: res.rows[0] };
  }

  async listTokens(userId) {
    const res = await this.dbQuery(
      `SELECT id, name, token_prefix AS "tokenPrefix", scopes, rate_limit_per_min AS "rateLimitPerMin",
              last_used_at AS "lastUsedAt", expires_at AS "expiresAt", revoked_at AS "revokedAt", created_at AS "createdAt"
       FROM mcp_tokens
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );
    return res.rows || [];
  }

  async revokeToken({ userId, tokenId }) {
    const res = await this.dbQuery(
      `UPDATE mcp_tokens SET revoked_at = NOW()
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
       RETURNING id, revoked_at AS "revokedAt"`,
      [tokenId, userId]
    );
    if (res.rowCount === 0) {
      throw Object.assign(new Error('MCP token not found or already revoked.'), { statusCode: 404 });
    }
    return { revoked: true, id: res.rows[0].id, revokedAt: res.rows[0].revokedAt };
  }

  async verifyBearerToken(rawToken) {
    if (!rawToken || !String(rawToken).startsWith('dsa_mcp_')) {
      throw Object.assign(new Error('Valid scoped MCP token (dsa_mcp_...) required.'), { statusCode: 401 });
    }
    const tokenHash = hashMcpToken(rawToken);
    const res = await this.dbQuery(
      `SELECT t.id, t.user_id AS "userId", t.name, t.scopes, t.rate_limit_per_min AS "rateLimitPerMin",
              t.expires_at AS "expiresAt", t.revoked_at AS "revokedAt",
              u.role, u.is_active AS "isActive"
       FROM mcp_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );
    const row = res.rows[0];
    if (!row || row.isActive === false) {
      throw Object.assign(new Error('Invalid MCP token.'), { statusCode: 401 });
    }
    if (row.revokedAt) {
      throw Object.assign(new Error('MCP token has been revoked.'), { statusCode: 401 });
    }
    if (new Date(row.expiresAt).getTime() <= Date.now()) {
      throw Object.assign(new Error('MCP token has expired.'), { statusCode: 401 });
    }
    this.dbQuery('UPDATE mcp_tokens SET last_used_at = NOW() WHERE id = $1', [row.id]).catch(() => {});
    return row;
  }

  assertScopeForTool(tokenRecord, toolName) {
    const needed = requiredScopeForTool(toolName);
    const scopes = Array.isArray(tokenRecord?.scopes) ? tokenRecord.scopes : [];
    if (!scopes.includes(needed)) {
      throw Object.assign(
        new Error(`Insufficient MCP scope: tool "${toolName}" requires "${needed}".`),
        { statusCode: 403, requiredScope: needed }
      );
    }
  }
}

export const mcpTokenService = new McpTokenService();
