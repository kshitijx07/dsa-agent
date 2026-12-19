import crypto from 'node:crypto';
import { promisify } from 'node:util';
import config from '../config/index.js';
import { query as pgQuery } from '../db/pool.js';
import { BoundedMap } from '../core/utils/boundedMap.js';
import { logger } from '../core/utils/logger.js';
import { resolveEffectivePlan, getPlanConfig } from '../config/plans.js';
import { cacheService } from './cacheService.js';
import { metricsService } from './metricsService.js';

function hashOpaqueToken(raw) {
  return crypto.createHash('sha256').update(String(raw || ''), 'utf8').digest('hex');
}

export function getPublicJwks(cfg = config) {
  if (cfg.jwtAlgorithm !== 'RS256' || !cfg.jwtPublicKey) {
    return { keys: [] };
  }
  const keyObj = crypto.createPublicKey(cfg.jwtPublicKey);
  const jwk = keyObj.export({ format: 'jwk' });
  return {
    keys: [{
      ...jwk,
      use: 'sig',
      alg: 'RS256',
      kid: cfg.jwtKeyId || 'dsa-key-1',
    }],
  };
}

const scryptAsync = promisify(crypto.scrypt);
// Hard-capped LRU cache so logout storms never leak memory indefinitely.
const memoryRevokedJtis = new BoundedMap({ maxEntries: 10000 });

function pruneExpiredMemoryJtis() {
  // BoundedMap automatically evicts least-recently-used entries at maxEntries.
  return memoryRevokedJtis.size;
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw Object.assign(new Error('Password must be at least 8 characters long.'), { statusCode: 400 });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexKey] = parts;
  const derived = await scryptAsync(password, salt, 64);
  const expected = Buffer.from(hexKey, 'hex');
  const actual = Buffer.from(derived);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function signJwt(
  payload,
  {
    secret = config.jwtSecret,
    expiresInSeconds = config.jwtExpiresInSeconds,
    algorithm = config.jwtAlgorithm,
    privateKey = config.jwtPrivateKey,
    keyId = config.jwtKeyId,
  } = {}
) {
  const now = Math.floor(Date.now() / 1000);
  const useRsa = algorithm === 'RS256' && Boolean(privateKey);
  const alg = useRsa ? 'RS256' : 'HS256';
  const claims = {
    sub: payload.sub || payload.id,
    email: payload.email,
    name: payload.name,
    role: payload.role || 'user',
    jti: payload.jti || crypto.randomUUID(),
    iat: now,
    exp: now + expiresInSeconds,
  };
  const headerObj = useRsa ? { alg, typ: 'JWT', kid: keyId || 'dsa-key-1' } : { alg, typ: 'JWT' };
  const headerB64 = base64UrlEncode(JSON.stringify(headerObj));
  const payloadB64 = base64UrlEncode(JSON.stringify(claims));
  const signingInput = `${headerB64}.${payloadB64}`;
  const sigB64 = useRsa
    ? crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url')
    : crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${sigB64}`;
}

export function verifyJwtSignatureAndClaims(
  token,
  secret = config.jwtSecret,
  { algorithm = config.jwtAlgorithm, publicKey = config.jwtPublicKey } = {}
) {
  if (typeof token !== 'string') {
    throw Object.assign(new Error('Invalid token format.'), { statusCode: 401 });
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw Object.assign(new Error('Malformed JWT token.'), { statusCode: 401 });
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let claims;
  try {
    header = JSON.parse(base64UrlDecode(headerB64));
    claims = JSON.parse(base64UrlDecode(payloadB64));
  } catch {
    throw Object.assign(new Error('Unparseable JWT token.'), { statusCode: 401 });
  }

  const signingInput = `${headerB64}.${payloadB64}`;
  if (header?.alg === 'RS256' && publicKey && algorithm === 'RS256') {
    const ok = crypto.verify(
      'RSA-SHA256',
      Buffer.from(signingInput),
      publicKey,
      Buffer.from(sigB64, 'base64url')
    );
    if (!ok) {
      throw Object.assign(new Error('Invalid JWT signature.'), { statusCode: 401 });
    }
  } else if (header?.alg === 'HS256' && !(algorithm === 'RS256' && publicKey)) {
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(signingInput)
      .digest();
    const actualSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      throw Object.assign(new Error('Invalid JWT signature.'), { statusCode: 401 });
    }
  } else {
    throw Object.assign(new Error('Unsupported JWT algorithm.'), { statusCode: 401 });
  }

  const now = Math.floor(Date.now() / 1000);
  if (!claims.exp || claims.exp <= now) {
    throw Object.assign(new Error('JWT token has expired.'), { statusCode: 401 });
  }

  return claims;
}

export class PostgresUserRepository {
  async findByEmail(email) {
    const res = await pgQuery(
      `SELECT u.id, u.email, u.name, u.password_hash, u.role, u.is_active, u.last_login_at, u.created_at,
              u.display_handle, u.show_on_leaderboard, u.target_company_slug,
              u.xp_total, u.streak_days, u.longest_streak,
              COALESCE(s.plan_tier, 'free') AS plan_tier,
              COALESCE(s.status, 'active') AS plan_status,
              COALESCE(s.billing_cycle, 'none') AS billing_cycle,
              s.current_period_end,
              s.cancel_at_period_end
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       WHERE LOWER(u.email) = LOWER($1)
       LIMIT 1`,
      [email]
    );
    return res.rows[0] || null;
  }

  async findById(id) {
    const res = await pgQuery(
      `SELECT u.id, u.email, u.name, u.role, u.is_active, u.last_login_at, u.created_at,
              u.display_handle, u.show_on_leaderboard, u.target_company_slug,
              u.xp_total, u.streak_days, u.longest_streak,
              COALESCE(s.plan_tier, 'free') AS plan_tier,
              COALESCE(s.status, 'active') AS plan_status,
              COALESCE(s.billing_cycle, 'none') AS billing_cycle,
              s.current_period_end,
              s.cancel_at_period_end
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       WHERE u.id = $1
       LIMIT 1`,
      [id]
    );
    return res.rows[0] || null;
  }

  async createUser({ email, name, passwordHash, role = 'user' }) {
    const res = await pgQuery(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES (LOWER($1), $2, $3, $4)
       RETURNING id, email, name, role, is_active, created_at`,
      [email.trim(), name.trim(), passwordHash, role]
    );
    return res.rows[0];
  }

  async countUsers() {
    const res = await pgQuery('SELECT COUNT(*)::int AS count FROM users');
    return res.rows[0]?.count || 0;
  }

  async touchLastLogin(id) {
    await pgQuery('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [id]);
  }

  async isTokenRevoked(jti) {
    const memExp = memoryRevokedJtis.get(jti);
    if (memExp && memExp > Date.now()) return true;
    if (memExp && memExp <= Date.now()) memoryRevokedJtis.delete(jti);
    const res = await pgQuery(
      'SELECT 1 FROM revoked_tokens WHERE jti = $1 AND expires_at > NOW() LIMIT 1',
      [jti]
    );
    return Boolean(res.rows[0]);
  }

  async revokeToken({ jti, userId, expiresAt }) {
    pruneExpiredMemoryJtis();
    const expMs = expiresAt ? new Date(expiresAt).getTime() : Date.now() + 86400000;
    memoryRevokedJtis.set(jti, expMs);
    await pgQuery(
      `INSERT INTO revoked_tokens (jti, user_id, expires_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (jti) DO NOTHING`,
      [jti, userId || null, expiresAt]
    );
  }
}

export class AuthService {
  constructor(deps = {}) {
    this.repo = deps.repo || new PostgresUserRepository();
    this.dbQuery = deps.dbQuery || pgQuery;
    this.secret = deps.secret || config.jwtSecret;
    this.expiresInSeconds = deps.expiresInSeconds || config.jwtExpiresInSeconds;
    this.refreshExpiresInSeconds = deps.refreshExpiresInSeconds || config.refreshTokenExpiresInSeconds || 14 * 86400;
    this.defaultAdminEmail = 'defaultAdminEmail' in deps ? deps.defaultAdminEmail : config.defaultAdminEmail;
    this.defaultAdminPassword = 'defaultAdminPassword' in deps ? deps.defaultAdminPassword : config.defaultAdminPassword;
    this.enableIdentityCache = deps.enableIdentityCache ?? (!deps.repo);
    this.cache = deps.cacheService || cacheService;

    if (this.enableIdentityCache && typeof this.cache?.subscribeInvalidation === 'function') {
      this.cache.subscribeInvalidation((msg) => {
        if (msg?.type === 'auth_cache_invalidate' && msg.payload?.userId) {
          this.cache.del?.(`auth:user:${msg.payload.userId}`);
        }
      });
    }
  }

  async invalidateUserCache(userId) {
    if (!userId) return;
    await this.cache?.del?.(`auth:user:${userId}`);
    await this.cache?.publishInvalidation?.('auth_cache_invalidate', { userId });
  }

  async issueRefreshToken({ userId, familyId = null, userAgent = '', ipAddress = '' }) {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashOpaqueToken(rawToken);
    const fam = familyId || crypto.randomUUID();
    const expiresAt = new Date(Date.now() + this.refreshExpiresInSeconds * 1000);
    await this.dbQuery(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, user_agent, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, fam, tokenHash, expiresAt.toISOString(), String(userAgent || '').slice(0, 200), String(ipAddress || '').slice(0, 80)]
    );
    return { refreshToken: rawToken, familyId: fam, expiresAt: expiresAt.toISOString() };
  }

  /**
   * RFC 9700 rotating refresh token with reuse detection:
   * Presenting a previously rotated/revoked token revokes the ENTIRE family_id immediately.
   */
  async rotateRefreshToken({ rawRefreshToken, userAgent = '', ipAddress = '' }) {
    if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
      throw Object.assign(new Error('Refresh token required.'), { statusCode: 401 });
    }
    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const foundRes = await this.dbQuery(
      `SELECT id, user_id, family_id, expires_at, revoked_at, replaced_by_hash
       FROM refresh_tokens WHERE token_hash = $1 LIMIT 1`,
      [tokenHash]
    );
    const row = foundRes.rows[0];
    if (!row) {
      throw Object.assign(new Error('Invalid refresh token.'), { statusCode: 401 });
    }
    if (row.revoked_at || row.replaced_by_hash) {
      // Token reuse detected! Revoke entire family to stop stolen-token replay.
      metricsService.inc('refreshTokenReuseDetected');
      await this.dbQuery(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`, [row.family_id]);
      await this.invalidateUserCache(row.user_id);
      logger.warn({ event: 'refresh_token_reuse_detected', userId: row.user_id, familyId: row.family_id });
      throw Object.assign(new Error('Refresh token reuse detected. Please sign in again.'), { statusCode: 401, code: 'TOKEN_REUSE_DETECTED' });
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw Object.assign(new Error('Refresh token expired.'), { statusCode: 401 });
    }

    const record = await this.repo.findById(row.user_id);
    if (!record || record.is_active === false) {
      throw Object.assign(new Error('Account disabled or missing.'), { statusCode: 401 });
    }

    const next = await this.issueRefreshToken({ userId: row.user_id, familyId: row.family_id, userAgent, ipAddress });
    await this.dbQuery(
      `UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by_hash = $2 WHERE id = $1`,
      [row.id, hashOpaqueToken(next.refreshToken)]
    );
    const user = this.sanitizeUser(record);
    const token = signJwt(user, { secret: this.secret, expiresInSeconds: this.expiresInSeconds });
    return { user, token, expiresInSeconds: this.expiresInSeconds, refreshToken: next.refreshToken };
  }

  async revokeRefreshToken(rawRefreshToken) {
    if (!rawRefreshToken) return;
    try {
      await this.dbQuery(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`, [
        hashOpaqueToken(rawRefreshToken),
      ]);
    } catch { /* idempotent */ }
  }

  sanitizeUser(row) {
    if (!row) return null;
    const role = row.role || 'user';
    const rawPlan = row.plan_tier || 'free';
    const rawStatus = row.plan_status || 'active';
    const currentPeriodEnd = row.current_period_end || null;
    const effectivePlan = resolveEffectivePlan({
      role,
      planTier: rawPlan,
      planStatus: rawStatus,
      currentPeriodEnd,
    });
    const isExpired = rawPlan !== 'free' && currentPeriodEnd && new Date(currentPeriodEnd).getTime() <= Date.now();
    const planStatus = isExpired ? 'expired' : rawStatus;
    const planLimits = getPlanConfig(effectivePlan).limits;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role,
      planTier: isExpired ? 'free' : rawPlan,
      planStatus,
      effectivePlan,
      rateLimitPerMinute: planLimits.rateLimitPerMinute,
      billingCycle: isExpired ? 'none' : (row.billing_cycle || 'none'),
      currentPeriodEnd: isExpired ? null : currentPeriodEnd,
      cancelAtPeriodEnd: isExpired ? false : Boolean(row.cancel_at_period_end),
      displayHandle: row.display_handle || row.name || null,
      showOnLeaderboard: row.show_on_leaderboard !== false,
      targetCompanySlug: row.target_company_slug || null,
      xpTotal: Number(row.xp_total || 0),
      streakDays: Number(row.streak_days || 0),
      longestStreak: Number(row.longest_streak || 0),
      isActive: row.is_active !== false,
      lastLoginAt: row.last_login_at || null,
      createdAt: row.created_at || null,
    };
  }

  async register({ email, name, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw Object.assign(new Error('Valid email address is required.'), { statusCode: 400 });
    }
    if (cleanName.length < 2) {
      throw Object.assign(new Error('Name must be at least 2 characters.'), { statusCode: 400 });
    }

    const existing = await this.repo.findByEmail(cleanEmail);
    if (existing) {
      throw Object.assign(new Error('An account with this email already exists.'), { statusCode: 409 });
    }

    const passwordHash = await hashPassword(password);
    // Public sign-up ALWAYS creates a least-privilege 'user'. Admins are created only by the
    // server-side setup step (ensureSeedAdmin), which requires DEFAULT_ADMIN_EMAIL + PASSWORD.
    let created;
    try {
      created = await this.repo.createUser({
        email: cleanEmail,
        name: cleanName,
        passwordHash,
        role: 'user',
      });
    } catch (err) {
      // Two sign-ups with the same email at once: the check above passed for both; the DB unique index wins.
      if (err?.code === '23505') {
        throw Object.assign(new Error('An account with this email already exists.'), { statusCode: 409 });
      }
      throw err;
    }
    const user = this.sanitizeUser(created);
    const token = signJwt(user, { secret: this.secret, expiresInSeconds: this.expiresInSeconds });
    logger.info({ event: 'user_registered', userId: user.id, role: user.role });
    return { user, token, expiresInSeconds: this.expiresInSeconds };
  }

  async login({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const record = await this.repo.findByEmail(cleanEmail);
    if (!record) {
      throw Object.assign(new Error('Invalid email or password.'), { statusCode: 401 });
    }
    if (record.is_active === false) {
      throw Object.assign(new Error('Account is disabled.'), { statusCode: 403 });
    }
    const valid = await verifyPassword(String(password || ''), record.password_hash);
    if (!valid) {
      throw Object.assign(new Error('Invalid email or password.'), { statusCode: 401 });
    }
    await this.repo.touchLastLogin(record.id);
    const user = this.sanitizeUser(record);
    const token = signJwt(user, { secret: this.secret, expiresInSeconds: this.expiresInSeconds });
    logger.info({ event: 'user_logged_in', userId: user.id, role: user.role });
    return { user, token, expiresInSeconds: this.expiresInSeconds };
  }

  async verifyAccessToken(token) {
    const claims = verifyJwtSignatureAndClaims(token, this.secret);
    if (claims.jti && (await this.repo.isTokenRevoked(claims.jti))) {
      throw Object.assign(new Error('Session token has been revoked.'), { statusCode: 401 });
    }

    // Short-TTL Redis identity & plan cache (invalidated immediately on upgrade/expiry/role change/logout).
    const cacheKey = `auth:user:${claims.sub}`;
    let record = this.enableIdentityCache ? await this.cache?.get?.(cacheKey) : null;
    if (!record) {
      record = await this.repo.findById(claims.sub);
      if (record && record.is_active !== false && this.enableIdentityCache) {
        await this.cache?.set?.(cacheKey, record, 30);
      }
    }
    if (!record || record.is_active === false) {
      throw Object.assign(new Error('Account is disabled or no longer exists.'), { statusCode: 401 });
    }
    const rawPlan = record.plan_tier || 'free';
    const rawStatus = record.plan_status || 'active';
    const currentPeriodEnd = record.current_period_end || null;
    const isExpired = rawPlan !== 'free' && currentPeriodEnd && new Date(currentPeriodEnd).getTime() <= Date.now();
    const effectivePlan = resolveEffectivePlan({
      role: record.role || 'user',
      planTier: rawPlan,
      planStatus: rawStatus,
      currentPeriodEnd,
    });
    const planLimits = getPlanConfig(effectivePlan).limits;
    return {
      user: {
        id: record.id,
        email: record.email,
        name: record.name,
        role: record.role || 'user',
        planTier: isExpired ? 'free' : rawPlan,
        planStatus: isExpired ? 'expired' : rawStatus,
        effectivePlan,
        rateLimitPerMinute: planLimits.rateLimitPerMinute,
        billingCycle: isExpired ? 'none' : (record.billing_cycle || 'none'),
        currentPeriodEnd: isExpired ? null : currentPeriodEnd,
        cancelAtPeriodEnd: isExpired ? false : Boolean(record.cancel_at_period_end),
        displayHandle: record.display_handle || record.name || null,
        showOnLeaderboard: record.show_on_leaderboard !== false,
        targetCompanySlug: record.target_company_slug || null,
        xpTotal: Number(record.xp_total || 0),
        streakDays: Number(record.streak_days || 0),
        longestStreak: Number(record.longest_streak || 0),
      },
      claims,
    };
  }

  async logout(token) {
    try {
      const claims = verifyJwtSignatureAndClaims(token, this.secret);
      if (claims?.jti) {
        await this.repo.revokeToken({
          jti: claims.jti,
          userId: claims.sub,
          expiresAt: new Date(claims.exp * 1000).toISOString(),
        });
        await this.invalidateUserCache(claims.sub);
      }
    } catch {
      // Idempotent logout if token is already invalid/expired
    }
    return { loggedOut: true };
  }

  async ensureSeedAdmin() {
    if (!this.defaultAdminEmail || !this.defaultAdminPassword) return null;
    const adminEmail = String(this.defaultAdminEmail).trim().toLowerCase();
    try {
      const existing = await this.repo.findByEmail(adminEmail);
      if (existing) {
        if (existing.role === 'admin') return this.sanitizeUser(existing);
        // Someone registered the admin email through public sign-up. Never promote that
        // account: its password belongs to whoever registered it.
        logger.error({
          event: 'seed_admin_email_taken_by_non_admin',
          userId: existing.id,
          action: 'Admin NOT created. Remove or rename that account, or choose another DEFAULT_ADMIN_EMAIL.',
        });
        return null;
      }
      const passwordHash = await hashPassword(this.defaultAdminPassword);
      const created = await this.repo.createUser({
        email: adminEmail,
        name: 'Platform Admin',
        passwordHash,
        role: 'admin',
      });
      logger.info({ event: 'seed_admin_created', email: created.email });
      return this.sanitizeUser(created);
    } catch (err) {
      logger.warn({ event: 'seed_admin_skipped', error: err.message });
      return null;
    }
  }
}

export const authService = new AuthService();
