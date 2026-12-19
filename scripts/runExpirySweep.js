import { closePool } from '../db/pool.js';
import { cacheService } from '../services/cacheService.js';
import { billingService } from '../services/billingService.js';
import { governanceService } from '../services/governanceService.js';
import { logger } from '../core/utils/logger.js';

/**
 * Standalone singleton maintenance job for Kubernetes CronJob / Cloud Run Jobs.
 * Uses a distributed Redis leader lock so overlapping triggers never double-run.
 */
async function main() {
  const lock = await cacheService.acquireLock('expiry_sweep_job', 120_000);
  if (!lock.acquired) {
    logger.info({ event: 'expiry_sweep_skipped_lock_held' });
    return;
  }
  try {
    const expired = await billingService.expireEndedSubscriptions();
    const outbox = await governanceService.processOutboxBatch({ batchSize: 25 });
    logger.info({ event: 'maintenance_job_complete', expired, outbox });
    console.log(JSON.stringify({ status: 'ok', expired, outbox }));
  } finally {
    await lock.release();
    await cacheService.close();
    await closePool();
  }
}

main().catch(async (err) => {
  console.error('❌ Maintenance job failed:', err.message);
  await cacheService.close().catch(() => {});
  await closePool().catch(() => {});
  process.exit(1);
});
