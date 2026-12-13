import pg from 'pg';
import config from '../config/index.js';
import { logger } from '../core/utils/logger.js';

const { Pool } = pg;

let pool = null;

export function getPool() {
  if (!pool) {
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
