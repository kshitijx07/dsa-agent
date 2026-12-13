import { SQSClient, SendMessageCommand, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import config from '../../config/index.js';
import { query as pgQuery } from '../../db/pool.js';
import { logger } from '../../core/utils/logger.js';

export const MAX_JOB_ATTEMPTS = 3;
export const RUNNING_STATUSES = ['extracting', 'chunking', 'embedding', 'indexing'];
// A running job with no heartbeat for this long is treated as abandoned (its worker crashed or was killed).
export const STALE_AFTER_MS = Number(process.env.JOB_STALE_AFTER_MS || 15 * 60 * 1000);

export class PostgresLocalJobQueue {
  async enqueue({ sourceId = null, jobType = 'sync', payload = {} }) {
    const res = await pgQuery(
      `INSERT INTO ingestion_jobs (source_id, job_type, status, payload)
       VALUES ($1, $2, 'queued', $3::jsonb)
       RETURNING *`,
      [sourceId, jobType, JSON.stringify(payload)]
    );
    return res.rows[0];
  }

  /**
   * Claims the oldest runnable job: a queued one, or one whose worker died mid-run (no heartbeat for
   * JOB_STALE_AFTER_MS). Jobs that already used MAX_JOB_ATTEMPTS are marked failed instead.
   * FOR UPDATE SKIP LOCKED makes concurrent workers take different rows.
   */
  async claimNext() {
    await this.failExhaustedStaleJobs();
    const res = await pgQuery(
      `WITH next_job AS (
         SELECT id
         FROM ingestion_jobs
         WHERE status = 'queued'
            OR (status = ANY($1::text[]) AND updated_at < NOW() - ($2::int * INTERVAL '1 millisecond') AND attempts < $3)
         ORDER BY created_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       UPDATE ingestion_jobs j
       SET status = 'extracting',
           attempts = j.attempts + 1,
           started_at = COALESCE(j.started_at, NOW()),
           updated_at = NOW()
       FROM next_job
       WHERE j.id = next_job.id
       RETURNING j.*`,
      [RUNNING_STATUSES, STALE_AFTER_MS, MAX_JOB_ATTEMPTS]
    );
    return res.rows[0] || null;
  }

  /**
   * Claims one specific job (an SQS message names it). Returns { job } when this worker may run it,
   * { state: 'busy' } while another live worker is running it (leave the message for later), or
   * { state: 'done' } when it is finished, failed, missing or out of attempts (drop the message).
   */
  async claimById(jobId) {
    await this.failExhaustedStaleJobs(jobId);
    const res = await pgQuery(
      `UPDATE ingestion_jobs
       SET status = 'extracting',
           attempts = attempts + 1,
           started_at = COALESCE(started_at, NOW()),
           updated_at = NOW()
       WHERE id = $1
         AND (status = 'queued'
              OR (status = ANY($2::text[]) AND updated_at < NOW() - ($3::int * INTERVAL '1 millisecond') AND attempts < $4))
       RETURNING *`,
      [jobId, RUNNING_STATUSES, STALE_AFTER_MS, MAX_JOB_ATTEMPTS]
    );
    if (res.rows[0]) return { job: res.rows[0] };
    const cur = await pgQuery('SELECT status FROM ingestion_jobs WHERE id = $1', [jobId]);
    return { state: RUNNING_STATUSES.includes(cur.rows[0]?.status) ? 'busy' : 'done' };
  }

  /** Running jobs whose worker died and that have no attempts left: mark failed so they stop. */
  async failExhaustedStaleJobs(jobId = null) {
    await pgQuery(
      `UPDATE ingestion_jobs
       SET status = 'failed',
           error_message = COALESCE(error_message, 'Worker stopped mid-job too many times; giving up.'),
           completed_at = NOW(),
           updated_at = NOW()
       WHERE status = ANY($1::text[])
         AND updated_at < NOW() - ($2::int * INTERVAL '1 millisecond')
         AND attempts >= $3
         AND ($4::uuid IS NULL OR id = $4::uuid)`,
      [RUNNING_STATUSES, STALE_AFTER_MS, MAX_JOB_ATTEMPTS, jobId]
    );
  }

  /** Called periodically while a job runs, so other workers can tell it is still alive. */
  async heartbeat(jobId) {
    await pgQuery(`UPDATE ingestion_jobs SET updated_at = NOW() WHERE id = $1 AND status = ANY($2::text[])`, [
      jobId,
      RUNNING_STATUSES,
    ]);
  }

  async updateStatus(jobId, status, { stats = null, errorMessage = null } = {}) {
    const completedAtClause = status === 'completed' || status === 'failed' ? ', completed_at = NOW()' : '';
    const res = await pgQuery(
      `UPDATE ingestion_jobs
       SET status = $2,
           stats = COALESCE($3::jsonb, stats),
           error_message = COALESCE($4, error_message),
           updated_at = NOW()
           ${completedAtClause}
       WHERE id = $1
       RETURNING *`,
      [jobId, status, stats ? JSON.stringify(stats) : null, errorMessage]
    );
    return res.rows[0];
  }

  async listJobs(limit = 20) {
    const res = await pgQuery(
      `SELECT j.*, s.source_key, s.name AS source_name
       FROM ingestion_jobs j
       LEFT JOIN sources s ON s.id = j.source_id
       ORDER BY j.created_at DESC
       LIMIT $1`,
      [limit]
    );
    return res.rows;
  }
}

export class SqsJobQueueAdapter extends PostgresLocalJobQueue {
  constructor(queueUrl = config.sqsQueueUrl) {
    super();
    this.queueUrl = queueUrl;
    this.sqs = new SQSClient({ region: config.awsRegion });
  }

  async enqueue({ sourceId = null, jobType = 'sync', payload = {} }) {
    const job = await super.enqueue({ sourceId, jobType, payload });
    const msgInput = {
      QueueUrl: this.queueUrl,
      MessageBody: JSON.stringify({ jobId: job.id, sourceId, jobType, payload }),
    };
    if (String(this.queueUrl).endsWith('.fifo')) {
      msgInput.MessageGroupId = sourceId || 'default-ingestion';
      msgInput.MessageDeduplicationId = job.id;
    }
    await this.sqs.send(new SendMessageCommand(msgInput));
    logger.info({ event: 'sqs_job_enqueued', jobId: job.id, queueUrl: this.queueUrl });
    return job;
  }

  async pollSqsOnce() {
    const res = await this.sqs.send(
      new ReceiveMessageCommand({
        QueueUrl: this.queueUrl,
        MaxNumberOfMessages: 1,
        WaitTimeSeconds: 5,
      })
    );
    const msg = res.Messages?.[0];
    if (!msg) return null;

    const body = JSON.parse(msg.Body);
    return {
      ...body,
      ack: async () => {
        await this.sqs.send(
          new DeleteMessageCommand({
            QueueUrl: this.queueUrl,
            ReceiptHandle: msg.ReceiptHandle,
          })
        );
      },
    };
  }
}

export function createJobQueue() {
  if (config.sqsQueueUrl) {
    return new SqsJobQueueAdapter(config.sqsQueueUrl);
  }
  return new PostgresLocalJobQueue();
}
