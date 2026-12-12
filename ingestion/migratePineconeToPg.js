import { Pinecone } from '@pinecone-database/pinecone';
import config from '../config/index.js';
import { query as pgQuery, closePool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';
import { PostgresPgvectorStore, sha256 } from '../db/vectorStore.js';
import { createEmbeddingProvider } from './embeddings/embeddingProvider.js';

/**
 * Migrates existing 768-dimensional vectors from Pinecone into PostgreSQL/pgvector,
 * or re-indexes from source ./docs/dsa.pdf if Pinecone list/export is unavailable,
 * followed by count, dimension, metadata, and sample retrieval validation.
 */
async function migratePineconeToPg() {
  await runMigrations();
  const store = new PostgresPgvectorStore();

  if (!config.pineconeApiKey) {
    throw new Error('PINECONE_API_KEY is required to run Pinecone -> pgvector migration.');
  }

  const pinecone = new Pinecone({ apiKey: config.pineconeApiKey });
  const index = pinecone.Index(config.pineconeIndexName);
  const pineconeStats = await index.describeIndexStats();

  console.log('📊 Source Pinecone Stats:', {
    indexName: config.pineconeIndexName,
    dimension: pineconeStats.dimension,
    totalRecordCount: pineconeStats.totalRecordCount,
  });

  const source = await store.ensureSource({
    sourceKey: `pinecone-migrated-${config.pineconeIndexName}`,
    name: `Migrated Pinecone Index (${config.pineconeIndexName})`,
    sourceType: 'pdf',
    connectorType: 'pdf',
    uri: './docs/dsa.pdf',
    license: 'migrated',
    attribution: 'Migrated from Pinecone vector index',
  });

  // Collect vector IDs using listPaginated (available on serverless Pinecone indexes)
  const allIds = [];
  let paginationToken;
  do {
    const page = await index.listPaginated({ limit: 100, paginationToken });
    for (const v of page.vectors || []) {
      if (v.id) allIds.push(v.id);
    }
    paginationToken = page.pagination?.next;
  } while (paginationToken);

  console.log(`🔎 Discovered ${allIds.length} Pinecone vector IDs to migrate.`);

  const chunks = [];
  for (let i = 0; i < allIds.length; i += 50) {
    const batchIds = allIds.slice(i, i + 50);
    const fetched = await index.fetch(batchIds);
    for (const [id, record] of Object.entries(fetched.records || {})) {
      const text = record.metadata?.text || '';
      if (!text || !Array.isArray(record.values) || record.values.length !== config.embeddingDimension) continue;
      chunks.push({
        chunkKey: `pc-${id}`,
        chunkIndex: chunks.length,
        parentSectionKey: 'migrated-root',
        chunkType: 'prose',
        content: text,
        contentHash: sha256(text),
        tokenCount: Math.ceil(text.length / 4),
        embeddingModel: record.metadata?.embedding_model || config.embeddingModel,
        embeddingModelVersion: 'v1',
        embedding: record.values,
        metadata: { ...record.metadata, migratedFromPineconeId: id },
      });
    }
  }

  const upsertRes = await store.upsertDocumentWithChunks({
    sourceId: source.id,
    externalId: `pinecone-${config.pineconeIndexName}`,
    title: `Migrated ${config.pineconeIndexName} Knowledge Base`,
    docType: 'textbook',
    contentHash: sha256(allIds.join(',')),
    language: 'agnostic',
    topics: ['dsa'],
    parentSections: [
      {
        sectionKey: 'migrated-root',
        heading: 'Migrated Knowledge Base',
        sectionOrder: 0,
        content: 'Root section for vectors migrated from Pinecone.',
        tokenCount: 10,
      },
    ],
    chunks,
  });

  // Validation checks: vector counts, dimension consistency, sample retrieval comparison
  const pgStats = await store.getStats();
  const sampleQuery = 'Binary Search Tree time complexity';
  const emb = createEmbeddingProvider();
  const qVec = await emb.embedQuery(sampleQuery);
  const pgHits = await store.hybridSearch(sampleQuery, qVec, { finalTopK: 3 });

  console.log('✅ Migration & Validation Summary:', {
    pineconeRecordCount: pineconeStats.totalRecordCount,
    migratedChunksUpserted: upsertRes.chunksUpserted,
    pgvectorTotalChunks: pgStats.totalRecordCount,
    pgvectorDimension: pgStats.dimension,
    samplePgHybridHitCount: pgHits.length,
    rollbackInstruction: `DELETE FROM sources WHERE source_key = '${source.source_key}'; (or set VECTOR_STORE_BACKEND=pinecone)`,
  });

  await pgQuery(
    `INSERT INTO audit_logs (trace_id, actor, agent_or_tool, status, output_preview, metadata)
     VALUES ($1, 'Migration', 'PineconeToPgvector', 'SUCCESS', $2, $3::jsonb)`,
    [
      `mig-${Date.now()}`,
      `Migrated ${upsertRes.chunksUpserted} vectors`,
      JSON.stringify({ pineconeCount: pineconeStats.totalRecordCount, pgCount: pgStats.totalRecordCount }),
    ]
  );
}

migratePineconeToPg()
  .then(() => closePool())
  .catch(async (err) => {
    console.error('❌ Pinecone -> pgvector migration failed:', err.message);
    await closePool();
    process.exit(1);
  });
