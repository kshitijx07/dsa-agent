import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool, closePool } from './pool.js';
import { logger } from '../core/utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

// Postgres advisory lock: two runs at once (two deploys, a retried job) wait for each other
// instead of both applying the same file.
export const MIGRATION_LOCK_KEY = 'dsa_migrations';

export async function runMigrations() {
  const client = await getPool().connect();
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [MIGRATION_LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS migrations_history (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = (await fs.readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith('.sql'))
      .sort();

    // Read only after holding the lock, so files another run just applied are skipped.
    const appliedRes = await client.query('SELECT filename FROM migrations_history');
    const applied = new Set(appliedRes.rows.map((r) => r.filename));

    const newlyApplied = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO migrations_history (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
      newlyApplied.push(file);
      logger.info({ event: 'migration_applied', filename: file });
    }

    return { applied: newlyApplied, totalFiles: files.length };
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [MIGRATION_LOCK_KEY]).catch(() => {});
    client.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then((res) => {
      console.log('✅ Migrations complete:', res);
      return closePool();
    })
    .catch(async (err) => {
      console.error('❌ Migration failed:', err.message);
      await closePool();
      process.exit(1);
    });
}
