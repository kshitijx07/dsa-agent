import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { PostgresLocalJobQueue } from '../../ingestion/queue/jobQueue.js';
import { processNextJob, MAX_JOB_ATTEMPTS } from '../../ingestion/worker.js';
import { checkDatabaseHealth, closePool, query } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const db = await checkDatabaseHealth().catch(() => ({ healthy: false }));
const skip = db.healthy ? false : 'test database not available (see .env.test.example)';
const TAG = `jobq-test-${Date.now()}`;

after(async () => {
  if (db.healthy) await query(`DELETE FROM ingestion_jobs WHERE payload->>'tag' = $1`, [TAG]);
  await closePool();
  await cacheService.close();
});

const queue = new PostgresLocalJobQueue();
const newJob = () => queue.enqueue({ jobType: 'sync', payload: { tag: TAG, sourceConfig: { sourceKey: 'k' } } });
const statusOf = async (id) => (await query('SELECT status, attempts FROM ingestion_jobs WHERE id = $1', [id])).rows[0];

/** Runner that records which jobs ran and marks them completed, like the real pipeline does. */
function recordingRunner() {
  const ran = [];
  const runJob = async (_cfg, { existingJob, jobQueue }) => {
    ran.push(existingJob.id);
    await jobQueue.updateStatus(existingJob.id, 'completed');
  };
  return { ran, deps: { runJob, resolveSource: async () => ({ sourceKey: 'k' }) } };
}

/** Fake SQS adapter: hands out the given messages once each and records acks. */
function fakeSqsQueue(messages) {
  const acked = [];
  const q = new PostgresLocalJobQueue();
  q.pollSqsOnce = async () => {
    const m = messages.shift();
    return m ? { ...m, ack: async () => acked.push(m.jobId) } : null;
  };
  return { q, acked };
}

describe('Fix 4.3: ingestion jobs never run twice and never stay stuck', { skip }, () => {
  beforeEach(async () => {
    await query(`DELETE FROM ingestion_jobs WHERE payload->>'tag' = $1`, [TAG]);
  });

  it('two workers claiming at once get different jobs (or none), never the same one', async () => {
    const job = await newJob();
    const [a, b] = await Promise.all([queue.claimNext(), queue.claimNext()]);
    const claimedIds = [a?.id, b?.id].filter((id) => id === job.id);
    assert.equal(claimedIds.length, 1);
  });

  it('a repeated SQS message for a finished job is acknowledged and not run again', async () => {
    const job = await newJob();
    const { ran, deps } = recordingRunner();
    const { q, acked } = fakeSqsQueue([{ jobId: job.id }, { jobId: job.id }]);
    await processNextJob(q, deps);
    await processNextJob(q, deps);
    assert.deepEqual(ran, [job.id], 'job ran exactly once');
    assert.deepEqual(acked, [job.id, job.id], 'both deliveries removed from the queue');
  });

  it('in SQS mode the worker does not also pick the same job up from Postgres', async () => {
    const job = await newJob(); // stored as 'queued' in Postgres AND (in real life) sent to SQS
    const { ran, deps } = recordingRunner();
    const { q } = fakeSqsQueue([]); // SQS has nothing for us right now
    const worked = await processNextJob(q, deps);
    assert.equal(worked, false);
    assert.deepEqual(ran, []);
    assert.equal((await statusOf(job.id)).status, 'queued', 'left for the worker that receives its SQS message');
  });

  it('a job stuck in a running state (worker crashed) is picked up again', async () => {
    const job = await newJob();
    await query(
      `UPDATE ingestion_jobs SET status = 'embedding', attempts = 1, updated_at = NOW() - INTERVAL '2 hours' WHERE id = $1`,
      [job.id]
    );
    const { ran, deps } = recordingRunner();
    await processNextJob(queue, deps);
    assert.deepEqual(ran, [job.id]);
    assert.equal((await statusOf(job.id)).status, 'completed');
  });

  it('a job that keeps crashing stops after the maximum attempts and is marked failed', async () => {
    const job = await newJob();
    await query(
      `UPDATE ingestion_jobs SET status = 'embedding', attempts = $2, updated_at = NOW() - INTERVAL '2 hours' WHERE id = $1`,
      [job.id, MAX_JOB_ATTEMPTS]
    );
    const { ran, deps } = recordingRunner();
    await processNextJob(queue, deps);
    assert.deepEqual(ran, []);
    assert.equal((await statusOf(job.id)).status, 'failed');
  });

  it('a running job that is still alive (recent heartbeat) is not taken by another worker', async () => {
    const job = await newJob();
    await query(`UPDATE ingestion_jobs SET status = 'embedding', attempts = 1, updated_at = NOW() WHERE id = $1`, [job.id]);
    const { ran, deps } = recordingRunner();
    await processNextJob(queue, deps);
    assert.deepEqual(ran, []);
  });

  it('an SQS message for a job another live worker is running is left for later, not run or dropped', async () => {
    const job = await newJob();
    await query(`UPDATE ingestion_jobs SET status = 'chunking', attempts = 1, updated_at = NOW() WHERE id = $1`, [job.id]);
    const { ran, deps } = recordingRunner();
    const { q, acked } = fakeSqsQueue([{ jobId: job.id }]);
    await processNextJob(q, deps);
    assert.deepEqual(ran, []);
    assert.deepEqual(acked, [], 'message must stay in SQS so it is redelivered if that worker dies');
  });

  it('a failing job is retried up to the maximum attempts, then marked failed and its message removed', async () => {
    const job = await newJob();
    const deliveries = Array.from({ length: MAX_JOB_ATTEMPTS + 1 }, () => ({ jobId: job.id }));
    const { q, acked } = fakeSqsQueue(deliveries);
    let runs = 0;
    const deps = {
      resolveSource: async () => ({ sourceKey: 'k' }),
      runJob: async () => {
        runs += 1;
        throw new Error('source unreachable');
      },
    };
    await processNextJob(q, deps); // attempt 1 fails -> back to queued, message kept for redelivery
    assert.equal((await statusOf(job.id)).status, 'queued');
    assert.deepEqual(acked, []);
    for (let i = 1; i < MAX_JOB_ATTEMPTS; i++) await processNextJob(q, deps); // remaining attempts
    assert.equal(runs, MAX_JOB_ATTEMPTS);
    assert.equal((await statusOf(job.id)).status, 'failed');
    assert.deepEqual(acked, [job.id], 'message removed after the last attempt');
    await processNextJob(q, deps); // a late redelivery of the failed job
    assert.equal(runs, MAX_JOB_ATTEMPTS, 'never runs again');
    assert.deepEqual(acked, [job.id, job.id]);
  });
});
