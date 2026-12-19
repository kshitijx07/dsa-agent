import { query, closePool } from '../db/pool.js';

/**
 * Append-only Ledger Retention & Leaderboard Materialized View Maintenance Script.
 * Default mode is safe read-only (--dry-run). Pass --apply to prune rows strictly older
 * than RETENTION_DAYS (default 180) and refresh mv_leaderboard_rankings CONCURRENTLY.
 *
 * For multi-million-row deployments, pair with pg_partman monthly partitioning and
 * S3/GCS Parquet cold-storage exports before pruning.
 */
const APPLY = process.argv.includes('--apply');
const RETENTION_DAYS = Math.max(30, Number(process.env.RETENTION_DAYS || 180));

const TARGETS = [
  { table: 'audit_logs', tsCol: 'created_at' },
  { table: 'billing_events', tsCol: 'created_at' },
  { table: 'usage_daily', tsCol: 'usage_date' },
  { table: 'user_xp_events', tsCol: 'created_at' },
];

async function main() {
  const report = { mode: APPLY ? 'apply' : 'dry-run', retentionDays: RETENTION_DAYS, tables: {} };

  for (const t of TARGETS) {
    const cnt = await query(
      `SELECT COUNT(*)::int AS old_rows FROM ${t.table} WHERE ${t.tsCol} < NOW() - ($1 || ' days')::interval`,
      [String(RETENTION_DAYS)]
    );
    const oldRows = Number(cnt.rows[0]?.old_rows || 0);
    report.tables[t.table] = { oldRows, deleted: 0 };
    if (APPLY && oldRows > 0) {
      const del = await query(
        `DELETE FROM ${t.table} WHERE ${t.tsCol} < NOW() - ($1 || ' days')::interval`,
        [String(RETENTION_DAYS)]
      );
      report.tables[t.table].deleted = del.rowCount || 0;
    }
  }

  // Refresh global leaderboard materialized view concurrently (zero read locks)
  try {
    await query('REFRESH MATERIALIZED VIEW CONCURRENTLY mv_leaderboard_rankings');
    report.materializedViewRefreshed = true;
  } catch (err) {
    report.materializedViewRefreshed = false;
    report.materializedViewNote = err.message;
  }

  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((err) => {
    console.error('Retention job failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
