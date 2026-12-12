import { fileURLToPath } from 'node:url';
import config from '../config/index.js';
import { query as pgQuery, closePool } from '../db/pool.js';
import { createJobQueue } from './queue/jobQueue.js';
import { runIngestionForSource } from './pipeline.js';
import { logger } from '../core/utils/logger.js';

const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_MS || 4000);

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

export async function processNextJob(queue) {
  let job = null;
  let ackSqs = null;

  // Prefer SQS queue when SQS_QUEUE_URL is configured; fall back to PostgreSQL SKIP LOCKED queue
  if (typeof queue.pollSqsOnce === 'function') {
    const sqsMessage = await queue.pollSqsOnce();
    if (sqsMessage) {
      ackSqs = sqsMessage.ack;
      if (sqsMessage.jobId) {
        const res = await pgQuery(
          `UPDATE ingestion_jobs
           SET status = 'extracting', attempts = attempts + 1, started_at = COALESCE(started_at, NOW()), updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [sqsMessage.jobId]
        );
        job = res.rows[0] || null;
      }
      if (!job) {
        job = {
          id: sqsMessage.jobId || `sqs-${Date.now()}`,
          source_id: sqsMessage.sourceId || null,
          job_type: sqsMessage.jobType || 'sync',
          payload: sqsMessage.payload || {},
        };
      }
    }
  }

  if (!job) {
    job = await queue.claimNext();
  }
  if (!job) return false;

  logger.info({ event: 'worker_claimed_job', jobId: job.id, jobType: job.job_type, viaSqs: Boolean(ackSqs) });
  try {
    const sourceConfig = await resolveSourceConfig(job);
    if (!sourceConfig) {
      throw new Error(`No source configuration found for job ${job.id}`);
    }

    await runIngestionForSource(sourceConfig, {
      mode: job.job_type === 'full' ? 'full' : 'incremental',
      existingJob: job,
      jobQueue: queue,
    });

    if (ackSqs) {
      await ackSqs();
    }
  } catch (err) {
    logger.error({ event: 'worker_job_error', jobId: job.id, error: err.message });
    if (typeof queue.updateStatus === 'function' && job.id) {
      try {
        await queue.updateStatus(job.id, 'failed', { errorMessage: err.message });
      } catch {
        // non-fatal status update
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

  let running = true;
  process.on('SIGINT', async () => {
    running = false;
    await closePool();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    running = false;
    await closePool();
    process.exit(0);
  });

  while (running) {
    try {
      const worked = await processNextJob(queue);
      if (!worked) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
    } catch (err) {
      logger.error({ event: 'worker_loop_error', error: err.message });
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
