import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { envFileFor, loadConfig, config } from '../../config/index.js';
import { assertDatabaseAllowed } from '../../db/pool.js';

const TEST_RUN = { NODE_TEST_CONTEXT: 'child-v8' };
const DEV_DB = 'postgresql://u:p@localhost:5432/dsa_intelligence';
const TEST_DB = 'postgresql://u:p@localhost:5432/dsa_intelligence_test';

describe('Fix 4.9: tests never use the development database or Redis', () => {
  it('test runs load .env.test, never .env', () => {
    assert.equal(envFileFor(TEST_RUN), '.env.test');
    assert.equal(envFileFor({}), '.env');
  });

  it('during a test run, a database whose name does not end in _test is refused', () => {
    const blocked = loadConfig({ ...TEST_RUN, DATABASE_URL: DEV_DB });
    assert.equal(blocked.testDatabaseBlocked, true);
    assert.throws(() => assertDatabaseAllowed(blocked), /non-test database/);

    const allowed = loadConfig({ ...TEST_RUN, DATABASE_URL: TEST_DB });
    assert.equal(allowed.testDatabaseBlocked, false);
    assert.doesNotThrow(() => assertDatabaseAllowed(allowed));
  });

  it('with no DATABASE_URL at all, a test run does not fall back to the dev database', () => {
    const cfg = loadConfig({ ...TEST_RUN });
    assert.equal(cfg.testDatabaseBlocked, true);
  });

  it('outside tests nothing changes', () => {
    const cfg = loadConfig({ DATABASE_URL: DEV_DB, REDIS_URL: 'redis://localhost:6379' });
    assert.equal(cfg.testDatabaseBlocked, false);
    assert.equal(cfg.redisUrl, 'redis://localhost:6379');
  });

  it('during a test run, Redis database 0 (the default) is not used; a separate index is', () => {
    assert.equal(loadConfig({ ...TEST_RUN, REDIS_URL: 'redis://localhost:6379' }).redisUrl, '');
    assert.equal(loadConfig({ ...TEST_RUN, REDIS_URL: 'redis://localhost:6379/0' }).redisUrl, '');
    assert.equal(loadConfig({ ...TEST_RUN, REDIS_URL: 'redis://localhost:6379/15' }).redisUrl, 'redis://localhost:6379/15');
  });

  it('this test process itself is not connected to the dev database', () => {
    const dbName = new URL(config.databaseUrl).pathname.slice(1);
    assert.ok(config.testDatabaseBlocked || dbName.endsWith('_test'), `tests are configured for "${dbName}"`);
  });
});
