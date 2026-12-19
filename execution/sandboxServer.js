import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { executeInSandbox } from './sandboxRunner.js';

/**
 * Standalone Remote Isolated Execution Plane HTTP Microservice Blueprint.
 * Run on a dedicated egress-disabled VPC host backed by Firecracker microVMs, gVisor (runsc),
 * or Kata Containers with ZERO database credentials and ZERO application secrets.
 *
 * API nodes connect via: SANDBOX_MODE=remote, SANDBOX_REMOTE_URL=https://..., SANDBOX_REMOTE_TOKEN=...
 */
const MAX_BODY_BYTES = 128 * 1024;

function tokenValid(authHeader, expectedToken) {
  if (!expectedToken) return false;
  const bearer = String(authHeader || '').startsWith('Bearer ') ? String(authHeader).slice(7).trim() : '';
  const a = Buffer.from(bearer, 'utf8');
  const b = Buffer.from(String(expectedToken), 'utf8');
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createSandboxHttpServer({
  authToken = process.env.SANDBOX_REMOTE_TOKEN || '',
  runner = executeInSandbox,
} = {}) {
  return http.createServer(async (req, res) => {
    const sendJson = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(obj));
    };

    if (req.method === 'GET' && req.url === '/healthz') {
      return sendJson(200, { status: 'ok', service: 'dsa-isolated-sandbox-plane', runtime: process.env.SANDBOX_MODE || 'disabled' });
    }

    if (req.method === 'POST' && req.url === '/v1/execute') {
      if (!tokenValid(req.headers.authorization, authToken)) {
        return sendJson(401, { error: 'Unauthorized execution plane request.' });
      }
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          return sendJson(413, { error: 'Execution payload exceeds 128KB limit.' });
        }
        chunks.push(chunk);
      }
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const out = await runner({
          code: body.code,
          language: body.language,
          problemKey: body.problemKey || null,
          testCases: Array.isArray(body.testCases) ? body.testCases : null,
          stdin: typeof body.stdin === 'string' ? body.stdin : '',
          traceId: String(req.headers['x-trace-id'] || 'sandbox'),
        });
        return sendJson(200, out);
      } catch (err) {
        return sendJson(400, { error: err.message || 'Invalid execution request.' });
      }
    }

    return sendJson(404, { error: 'Not found.' });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.SANDBOX_PORT || 4010);
  const server = createSandboxHttpServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`🔒 Isolated Sandbox Execution Plane listening on :${port}`);
  });
}
