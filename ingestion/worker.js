import { fileURLToPath } from 'node:url';
import config from '../config/index.js';
import { query as pgQuery, closePool } from '../db/pool.js';
import { createJobQueue, MAX_JOB_ATTEMPTS } from './queue/jobQueue.js';
import { runIngestionForSource } from './pipeline.js';
import { governanceService } from '../services/governanceService.js';
import { billingService } from '../services/billingService.js';
import { cacheService } from '../services/cacheService.js';
import { logger } from '../core/utils/logger.js';

const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_MS || 4000);
const HEARTBEAT_MS = Number(process.env.WORKER_HEARTBEAT_MS || 60000);
const SWEEP_INTERVAL_MS = Number(process.env.WORKER_SWEEP_INTERVAL_MS || 5 * 60 * 1000);
export { MAX_JOB_ATTEMPTS };

async function resolveSourceConfig(job) {
  let sourceConfig = job?.payload?.sourceConfig;
  if (!sourceConfig && job?.source_id) {
    const res = await pgQuery('SELECT * FROM sources WHERE id = $1', [job.source_id]);
    if (res.rows[0]) {
      const s = res.rows[0];
      sourceConfig = {
        sourceKey: s.source_key,
        name: s.name,
        sourceType: s.source_type,
        connectorType: s.connector_type,
        uri: s.uri,
        license: s.license,
        attribution: s.attribution,
        ...(s.config || {}),
      };
    }
  }
  return sourceConfig;
}

export async function processNextJob(queue, { runJob = runIngestionForSource, resolveSource = resolveSourceConfig } = {}) {
  let job = null;
  let ackSqs = null;

  if (typeof queue.pollSqsOnce === 'function') {
    // SQS mode: SQS decides who runs what. Do NOT also claim from Postgres, or a job stored as 'queued'
    // there and sent to SQS could run twice.
    const sqsMessage = await queue.pollSqsOnce();
    if (!sqsMessage) return false;
    ackSqs = sqsMessage.ack;
    if (sqsMessage.jobId) {
      const claim = await queue.claimById(sqsMessage.jobId);
      if (!claim.job) {
        if (claim.state === 'done') {
          // Repeated delivery of a finished/failed job: drop the message, never run it again.
          await ackSqs();
          logger.info({ event: 'worker_skipped_duplicate_message', jobId: sqsMessage.jobId });
        }
        // 'busy': another live worker is running it; leave the message so SQS redelivers it later
        // (if that worker dies, the job becomes stale and is claimed on a later delivery).
        return true;
      }
      job = claim.job;
    } else {
      job = {
        id: `sqs-${Date.now()}`,
        source_id: sqsMessage.sourceId || null,
        job_type: sqsMessage.jobType || 'sync',
        payload: sqsMessage.payload || {},
      };
    }
  } else {
    job = await queue.claimNext();
    if (!job) return false;
  }

  logger.info({ event: 'worker_claimed_job', jobId: job.id, jobType: job.job_type, attempt: job.attempts, viaSqs: Boolean(ackSqs) });
  // Heartbeat so other workers know this job is alive and do not reclaim it as stale.
  const heartbeat =
    typeof queue.heartbeat === 'function' && !String(job.id).startsWith('sqs-')
      ? setInterval(() => queue.heartbeat(job.id).catch(() => {}), HEARTBEAT_MS)
      : null;
  heartbeat?.unref?.();
  const hasJobRow = !String(job.id).startsWith('sqs-');
  let finished = true; // false = will be retried, so keep the SQS message
  try {
    const sourceConfig = await resolveSource(job);
    if (!sourceConfig) {
      throw new Error(`No source configuration found for job ${job.id}`);
    }
    await runJob(sourceConfig, {
      mode: job.job_type === 'full' ? 'full' : 'incremental',
      existingJob: job,
      jobQueue: queue,
    });
  } catch (err) {
    const attempt = Number(job.attempts) || 1;
    const retry = hasJobRow && attempt < MAX_JOB_ATTEMPTS;
    logger.error({ event: 'worker_job_error', jobId: job.id, attempt, willRetry: retry, error: err.message });
    if (!hasJobRow) {
      // No job record to count attempts: leave the message to SQS (its redrive policy moves it to the DLQ).
      finished = false;
    } else if (typeof queue.updateStatus === 'function') {
      try {
        // Retry: back to 'queued' (SQS redelivers the kept message / Postgres mode claims it again).
        await queue.updateStatus(job.id, retry ? 'queued' : 'failed', { errorMessage: err.message });
        finished = !retry;
      } catch {
        // non-fatal status update
      }
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    // Finished (success, or failed for the last time): remove the message so it is not redelivered.
    if (ackSqs && finished) {
      try {
        await ackSqs();
      } catch (err) {
        logger.warn({ event: 'worker_sqs_ack_failed', jobId: job.id, error: err.message });
      }
    }
  }
  return true;
}

async function main() {
  const queue = createJobQueue();
  logger.info({
    event: 'ingestion_worker_started',
    queueMode: config.sqsQueueUrl ? 'sqs' : 'postgresql-local',
    pollIntervalMs: POLL_INTERVAL_MS,
  });

  // Graceful shutdown: finish the current job, then exit. A second signal exits immediately
  // (an unfinished job is then picked up again once it goes stale).
  let running = true;
  const stop = (signal) => {
    if (!running) process.exit(1);
    running = false;
    logger.info({ event: 'worker_stopping', signal, note: 'finishing current job first' });
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));

  const outboxHandlers = {
    xp_awarded: async (evt) => {
      try {
        await pgQuery('REFRESH MATERIALIZED VIEW CONCURRENTLY mv_leaderboard_rankings');
      } catch {
        // View may not exist on older schemas before migration 013
      }
      logger.info({ event: 'outbox_xp_awarded_processed', eventKey: evt.event_key, aggregateId: evt.aggregate_id });
    },
    plan_changed: async (evt) => {
      const uid = evt.payload?.userId || evt.aggregate_id;
      if (uid) {
        await cacheService.del(`auth:user:${uid}`);
        await cacheService.publishInvalidation('auth_cache_invalidate', { userId: uid });
        await cacheService.publishInvalidation('rate_limit_reset', { userId: uid });
      }
      logger.info({ event: 'outbox_plan_changed_processed', eventKey: evt.event_key, userId: uid });
    },
    audit_export: async (evt) => {
      logger.info({ event: 'outbox_audit_export_processed', eventKey: evt.event_key });
    },
  };

  let lastSweepAt = 0;
  const runMaintenanceSweep = async () => {
    const lock = await cacheService.acquireLock('expiry_sweep_job', 120_000);
    if (!lock.acquired) return;
    try {
      const expired = await billingService.expireEndedSubscriptions().catch((err) => {
        logger.warn({ event: 'worker_expiry_sweep_error', error: err.message });
        return null;
      });
      const outbox = await governanceService.processOutboxBatch({ batchSize: 25, handlers: outboxHandlers }).catch((err) => {
        logger.warn({ event: 'worker_outbox_error', error: err.message });
        return null;
      });
      logger.info({ event: 'worker_maintenance_sweep', expired, outbox });
    } finally {
      await lock.release();
    }
  };

  while (running) {
    try {
      if (config.workerRunsSweeper && Date.now() - lastSweepAt >= SWEEP_INTERVAL_MS) {
        lastSweepAt = Date.now();
        await runMaintenanceSweep();
      }
      const worked = await processNextJob(queue);
      if (!worked) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
    } catch (err) {
      logger.error({ event: 'worker_loop_error', error: err.message });
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  }
  await cacheService.close().catch(() => {});
  await closePool();
  logger.info({ event: 'worker_stopped' });
  process.exit(0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
