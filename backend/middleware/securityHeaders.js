// One place for the browser security policy, used by Express (Docker / local) and copied into
// CloudFront's response headers policy (terraform/modules/cloudfront_alb). A test keeps them equal.

// The login token lives in localStorage, so the page must never run injected scripts.
// style-src allows inline styles because React style={...} attributes need it; Google Fonts is the only third party.
export const CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com'],
  'img-src': ["'self'", 'data:', 'blob:'],
  'connect-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
};

export function cspHeaderValue() {
  return Object.entries(CSP_DIRECTIVES)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * CORS origin check. A listed origin is allowed; requests without an Origin header (curl, same-origin GET)
 * are allowed. An empty list never means "everyone": outside production it means localhost only, and in
 * production it is a startup error, because the API accepts the user's credentials.
 */
export function buildCorsOriginCheck({ nodeEnv, corsOrigins = [] }) {
  if (nodeEnv === 'production' && corsOrigins.length === 0) {
    throw new Error(
      'SECURITY_CONFIG_ERROR: CORS_ORIGINS must list the site origin(s) (e.g. https://dxxxx.cloudfront.net) when NODE_ENV=production.'
    );
  }
  return (origin, callback) => {
    if (!origin) return callback(null, true);
    const allowed = corsOrigins.length ? corsOrigins.includes(origin) : LOCAL_ORIGIN.test(origin);
    if (allowed) return callback(null, true);
    return callback(Object.assign(new Error('Origin not allowed by CORS policy.'), { statusCode: 403 }));
  };
}
