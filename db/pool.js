import { readFile } from 'node:fs/promises';
import pg from 'pg';
import config from '../config/index.js';
import { logger } from '../core/utils/logger.js';

const { Pool } = pg;

let pool = null;
let readPool = null;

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

/**
 * Pool settings. With DB_HOST (AWS) the password is a function: pg calls it for every new connection, so
 * after RDS rotates the password (and the mounted secret file updates) new connections use the new one.
 * DB_SSL=require encrypts the connection (like libpq sslmode=require; the RDS CA is not in Node's store).
 */
export function buildPoolOptions(cfg = config) {
  const common = { max: cfg.pgPoolMax, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 };
  if (!cfg.dbHost) return { ...common, connectionString: cfg.databaseUrl };
  if (!cfg.dbUser || !cfg.dbPasswordFile) {
    throw new Error('DB_HOST is set, so DB_USER and DB_PASSWORD_FILE are required.');
  }
  return {
    ...common,
    host: cfg.dbHost,
    port: cfg.dbPort,
    database: cfg.dbName,
    user: cfg.dbUser,
    password: async () => (await readFile(cfg.dbPasswordFile, 'utf8')).trim(),
    ssl: cfg.dbSsl === 'require' ? { rejectUnauthorized: false } : false,
  };
}

export function getPool() {
  if (!pool) {
    assertDatabaseAllowed();
    pool = new Pool(buildPoolOptions(config));

    pool.on('error', (err) => {
      logger.error({ event: 'pg_pool_error', message: err.message });
    });
  }
  return pool;
}

export function getReadPool() {
  if (!config.databaseReadUrl) return getPool();
  if (!readPool) {
    assertDatabaseAllowed();
    readPool = new Pool({
      connectionString: config.databaseReadUrl,
      max: config.pgPoolMax,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
    readPool.on('error', (err) => {
      logger.error({ event: 'pg_read_pool_error', message: err.message });
    });
  }
  return readPool;
}

export async function query(text, params = []) {
  return getPool().query(text, params);
}

/**
 * Routes read-only OLAP/vector/leaderboard queries to DATABASE_READ_URL when configured,
 * falling back transparently to the primary pool on single-DB setups.
 */
export async function queryRead(text, params = []) {
  return getReadPool().query(text, params);
}

export function getPoolStats() {
  return {
    totalCount: pool?.totalCount || 0,
    idleCount: pool?.idleCount || 0,
    waitingCount: pool?.waitingCount || 0,
    readReplicaEnabled: Boolean(config.databaseReadUrl),
  };
}

/**
 * Runs a transaction with PostgreSQL Row-Level Security (RLS) strictly enabled via SET LOCAL.
 * Even a buggy query inside fn() cannot read or mutate another tenant's rows.
 */
export async function withTenantTransaction(userId, role = 'user', fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [String(userId || '')]);
    await client.query(`SELECT set_config('app.current_role', $1, true)`, [String(role || 'user')]);
    await client.query(`SELECT set_config('app.enforce_rls', 'on', true)`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve original error
    }
    throw err;
  } finally {
    client.release();
  }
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
  if (readPool) {
    await readPool.end();
    readPool = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}
