import config from '../../config/index.js';
import { authService } from '../../services/authService.js';

function extractAuthTokens(req) {
  const apiKeyHeader = req.headers['x-api-key'];
  const authHeader = req.headers.authorization;
  const apiKey = typeof apiKeyHeader === 'string' ? apiKeyHeader.trim() : '';
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  return { apiKey, bearerToken };
}

/**
 * Resolves caller identity from either:
 * 1) `x-api-key` or `Bearer <API_AUTH_KEYS>` service token (admin role)
 * 2) `Bearer <JWT>` user session token (user | admin role)
 * When `AUTH_MODE=optional` and `API_AUTH_REQUIRED=false`, anonymous requests proceed
 * with least-privilege `anonymous` identity; when required, unauthenticated callers get 401.
 */
export function createAuthMiddleware(authSvc = authService, options = {}) {
  return async function authMiddleware(req, res, next) {
    const { apiKey, bearerToken } = extractAuthTokens(req);
    const serviceToken = apiKey || (bearerToken && config.apiAuthKeys.includes(bearerToken) ? bearerToken : '');

    req.user = null;
    req.authType = 'anonymous';
    req.tenantId = req.ip || 'anonymous';

    if (serviceToken && config.apiAuthKeys.includes(serviceToken)) {
      req.user = {
        id: `service:${serviceToken.slice(0, 6)}`,
        email: 'service-account@local',
        name: 'API Key Client',
        role: 'admin',
      };
      req.authType = 'api_key';
      req.tenantId = `key:${serviceToken.slice(0, 6)}`;
      return next();
    }

    if (bearerToken) {
      try {
        const verified = await authSvc.verifyAccessToken(bearerToken);
        req.user = verified.user;
        req.authClaims = verified.claims;
        req.authType = 'jwt';
        req.tenantId = `user:${verified.user.id}`;
        return next();
      } catch (err) {
        return res.status(err.statusCode || 401).json({
          error: err.message || 'Unauthorized: invalid or expired token.',
          traceId: req.traceId,
        });
      }
    }

    const effectiveAuthMode = options.authMode || config.authMode;
    const authRequired = config.apiAuthRequired || effectiveAuthMode === 'required';
    if (authRequired) {
      return res.status(401).json({
        error: 'Unauthorized: valid Bearer JWT or x-api-key required.',
        traceId: req.traceId,
      });
    }

    return next();
  };
}

export const authMiddleware = createAuthMiddleware(authService);

/**
 * Enforces an authenticated identity even when AUTH_MODE=optional (e.g. /auth/me, /conversations).
 */
export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
      traceId: req.traceId,
    });
  }
  return next();
}

/**
 * Enforces RBAC role authorization (returns 401 if unauthenticated, 403 if insufficient role).
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required for this operation.',
        traceId: req.traceId,
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: requires role ${allowedRoles.join(' or ')}.`,
        traceId: req.traceId,
      });
    }
    return next();
  };
}
