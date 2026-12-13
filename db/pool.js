import pg from 'pg';
import config from '../config/index.js';
import { logger } from '../core/utils/logger.js';

const { Pool } = pg;

let pool = null;

/** During test runs, refuse any database that is not a dedicated *_test database (see config). */
export function assertDatabaseAllowed(cfg = config) {
  if (cfg.testDatabaseBlocked) {
    throw Object.assign(
      new Error(
        'Refusing to connect a test run to a non-test database. Create .env.test with a DATABASE_URL whose ' +
          'database name ends in "_test" (see .env.test.example).'
      ),
      { code: 'TEST_DATABASE_BLOCKED' }
    );
  }
}

export function getPool() {
  if (!pool) {
    assertDatabaseAllowed();
    pool = new Pool({
      connectionString: config.databaseUrl,
      max: config.pgPoolMax,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on('error', (err) => {
      logger.error({ event: 'pg_pool_error', message: err.message });
    });
  }
  return pool;
}

export async function query(text, params = []) {
  return getPool().query(text, params);
}

export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve original error if connection already closed
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDatabaseHealth() {
  const start = Date.now();
  try {
    const res = await query('SELECT 1 AS ok, extversion FROM pg_extension WHERE extname = $1', ['vector']);
    return {
      healthy: true,
      pgvectorInstalled: res.rows.length > 0,
      pgvectorVersion: res.rows[0]?.extversion || null,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      healthy: false,
      pgvectorInstalled: false,
      error: err.message,
      latencyMs: Date.now() - start,
    };
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
