import { SQSClient, SendMessageCommand, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import config from '../../config/index.js';
import { query as pgQuery } from '../../db/pool.js';
import { logger } from '../../core/utils/logger.js';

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

  async claimNext() {
    const res = await pgQuery(`
      WITH next_job AS (
        SELECT id
        FROM ingestion_jobs
        WHERE status = 'queued'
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
      RETURNING j.*
    `);
    return res.rows[0] || null;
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
