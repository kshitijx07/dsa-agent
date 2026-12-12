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
    if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
      logger.info({
        event: 'http_request',
        traceId,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
        tenantId: req.tenantId || 'anonymous',
      });
    }
  });

  next();
}

export function errorHandlerMiddleware(err, req, res, _next) {
  metricsService.inc('apiErrors');
  const status = err.statusCode || err.status || (err.name === 'ZodError' ? 400 : 500);
  logger.error({
    event: 'http_error',
    traceId: req.traceId || 'N/A',
    status,
    message: err.message,
  });

  res.status(status).json({
    error: err.message || 'Internal Server Error',
    traceId: req.traceId || 'N/A',
    details: err.name === 'ZodError' ? err.errors : undefined,
  });
}
