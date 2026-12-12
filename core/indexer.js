import { runMigrations } from '../db/migrate.js';
import { closePool } from '../db/pool.js';
import { runDefaultSeedIngestion } from '../ingestion/pipeline.js';

async function main() {
  console.log('🗄️ Ensuring PostgreSQL + pgvector schema migrations are applied...');
  await runMigrations();

  console.log('📚 Running modular RAG ingestion for ./docs/dsa.pdf...');
  const result = await runDefaultSeedIngestion({
    mode: process.argv.includes('--full') ? 'full' : 'incremental',
    onProgress: ({ completed, total }) => {
      console.log(`Embedded ${completed} / ${total} chunks...`);
    },
  });

  console.log('✅ Ingestion completed:', result.stats);
}

main()
  .then(() => closePool())
  .catch(async (err) => {
    console.error('❌ Document indexing failed:', err.message || err);
    await closePool();
    process.exit(1);
  });
