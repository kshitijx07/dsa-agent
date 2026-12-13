// M3: two migration runs (e.g. two deploys at once) must not apply the same file twice.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { runMigrations, MIGRATION_LOCK_KEY } from '../../db/migrate.js';
import { checkDatabaseHealth, closePool, getPool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const db = await checkDatabaseHealth().catch(() => ({ healthy: false }));
const skip = db.healthy ? false : 'test database not available (see .env.test.example)';

after(async () => {
  await closePool();
  await cacheService.close();
});

describe('M3: migrations run one at a time', { skip }, () => {
  it('waits while another run holds the migration lock', async () => {
    assert.equal(typeof MIGRATION_LOCK_KEY, 'string');
    const holder = await getPool().connect();
    try {
      await holder.query('SELECT pg_advisory_lock(hashtext($1))', [MIGRATION_LOCK_KEY]);
      let finished = false;
      const run = runMigrations().then((r) => { finished = true; return r; });
      await new Promise((r) => setTimeout(r, 700));
      assert.equal(finished, false, 'must wait for the other run');
      await holder.query('SELECT pg_advisory_unlock(hashtext($1))', [MIGRATION_LOCK_KEY]);
      const res = await run;
      assert.deepEqual(res.applied, [], 'nothing new to apply');
    } finally {
      holder.release();
    }
  });
});
