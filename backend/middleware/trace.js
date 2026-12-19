import crypto from 'node:crypto';
import { logger } from '../../core/utils/logger.js';
import { metricsService } from '../../services/metricsService.js';

export function traceMiddleware(req, res, next) {
  const incoming = req.headers['x-trace-id'];
  const traceId = typeof incoming === 'string' && incoming.trim()
    ? incoming.trim().slice(0, 64)
    : `req-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  req.traceId = traceId;
  res.setHeader('X-Trace-Id', traceId);
  const start = Date.now();

  res.on('finish', () => {
    const durationMs = Date.now() - start;
    if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
      metricsService.inc('requestsTotal');
      if (res.statusCode >= 500) metricsService.inc('http5xx');
      else if (res.statusCode >= 400) metricsService.inc('http4xx');
      else if (res.statusCode >= 200) metricsService.inc('http2xx');
      metricsService.observe('http', durationMs);
      logger.info({
        event: 'http_request',
        traceId,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs,
        tenantId: req.tenantId || 'anonymous',
      });
    }
  });

  next();
}

function errorStatus(err) {
  return err?.statusCode || err?.status || (err?.name === 'ZodError' ? 400 : 500);
}

/**
 * What a user may see. 4xx messages are written for users (bad input, auth, limits) and are kept;
 * 5xx messages come from internals (database, network, bugs) and are replaced by a generic text.
 * The full message is always in the server log with the traceId.
 */
export function publicErrorMessage(err) {
  const status = errorStatus(err);
  if (status >= 500) return 'Something went wrong on our side. Please try again; quote the reference id if it keeps happening.';
  return err?.message || 'Request failed.';
}

export function errorHandlerMiddleware(err, req, res, _next) {
  metricsService.inc('apiErrors');
  const status = errorStatus(err);
  logger.error({
    event: 'http_error',
    traceId: req.traceId || 'N/A',
    status,
    message: err.message,
  });

  res.status(status).json({
    error: publicErrorMessage(err),
    traceId: req.traceId || 'N/A',
    details: err.name === 'ZodError' ? err.errors : undefined,
  });
}
