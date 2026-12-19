import config from '../config/index.js';
import { logger } from '../core/utils/logger.js';

/**
 * Remote Isolated Code Execution Adapter (for production Cloud Run / EKS deployments
 * where mounting /var/run/docker.sock on API pods is forbidden).
 *
 * Connects to a dedicated execution service backed by Firecracker microVMs, gVisor (runsc),
 * or Kata Containers running inside an egress-disabled VPC subnet with zero database credentials.
 * Activate via: SANDBOX_MODE=remote, SANDBOX_REMOTE_URL=https://..., SANDBOX_REMOTE_TOKEN=...
 */
export async function executeInRemoteSandbox({
  code,
  language,
  problemKey = null,
  testCases = null,
  stdin = '',
  traceId = 'N/A',
  fetchImpl = globalThis.fetch,
} = {}) {
  const remoteUrl = String(config.sandboxRemoteUrl || '').replace(/\/+$/, '');
  if (!remoteUrl) {
    return {
      executed: false,
      executionStatus: 'disabled',
      language,
      staticOnly: true,
      message: 'SANDBOX_MODE=remote requires SANDBOX_REMOTE_URL pointing to the isolated execution plane.',
      results: [],
      durationMs: 0,
    };
  }
  const parsed = new URL(remoteUrl);
  if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error('SANDBOX_REMOTE_URL must use HTTPS in production.');
  }

  const controller = new AbortController();
  const timeoutMs = (config.sandboxTimeoutMs || 5000) + 10000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const resp = await fetchImpl(`${remoteUrl}/v1/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.sandboxRemoteToken ? { Authorization: `Bearer ${config.sandboxRemoteToken}` } : {}),
        'X-Trace-Id': traceId,
      },
      body: JSON.stringify({
        code,
        language,
        problemKey,
        testCases,
        stdin,
        limits: {
          timeoutMs: config.sandboxTimeoutMs,
          memoryMb: config.sandboxMemoryMb,
          cpuLimit: config.sandboxCpuLimit,
          pidsLimit: config.sandboxPidsLimit,
          maxOutputBytes: config.sandboxMaxOutputBytes,
        },
      }),
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || `Remote sandbox returned HTTP ${resp.status}`);
    }
    return {
      ...data,
      executed: Boolean(data.executed),
      language,
      durationMs: data.durationMs ?? (Date.now() - start),
    };
  } catch (err) {
    logger.error({ event: 'remote_sandbox_error', traceId, language, error: err.message });
    return {
      executed: false,
      executionStatus: 'error',
      language,
      staticOnly: true,
      message: `Remote execution service unavailable: ${err.message}`,
      results: [],
      durationMs: Date.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}
