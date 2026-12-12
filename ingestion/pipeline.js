import config from '../config/index.js';
import { query as pgQuery } from '../db/pool.js';
import { createVectorStore, sha256 } from '../db/vectorStore.js';
import { createEmbeddingProvider } from './embeddings/embeddingProvider.js';
import { createConnector } from './connectors/registry.js';
import { chunkStructuredDocument } from './chunkers/structureChunker.js';
import { chunkCodeDocument } from './chunkers/codeChunker.js';
import { createJobQueue } from './queue/jobQueue.js';
import { logger } from '../core/utils/logger.js';

export async function runIngestionForSource(sourceConfig, options = {}) {
  const vectorStore = options.vectorStore || createVectorStore();
  const embeddingProvider = options.embeddingProvider || createEmbeddingProvider();
  const jobQueue = options.jobQueue || createJobQueue();
  const mode = options.mode || 'incremental'; // 'full' | 'incremental'

  let job = options.existingJob || null;
  const sourceRow = await vectorStore.ensureSource({
    sourceKey: sourceConfig.sourceKey,
    name: sourceConfig.name || sourceConfig.sourceKey,
    sourceType: sourceConfig.sourceType,
    connectorType: sourceConfig.connectorType || sourceConfig.sourceType,
    uri: sourceConfig.uri,
    license: sourceConfig.license,
    attribution: sourceConfig.attribution,
    sourceConfig,
  });

  if (!job) {
    job = await jobQueue.enqueue({
      sourceId: sourceRow.id,
      jobType: mode,
      payload: { sourceKey: sourceConfig.sourceKey },
    });
  }

  const stats = {
    sourceKey: sourceRow.source_key,
    documentsFetched: 0,
    documentsInserted: 0,
    documentsUpdated: 0,
    documentsUnchanged: 0,
    documentsSoftDeleted: 0,
    chunksEmbedded: 0,
  };

  try {
    await jobQueue.updateStatus(job.id, 'extracting');
    const connector = createConnector(sourceConfig);
    const docs = await connector.fetchDocuments();
    stats.documentsFetched = docs.length;

    const activeExternalIds = [];
    const embMeta = embeddingProvider.getMetadata();

    for (const doc of docs) {
      activeExternalIds.push(doc.externalId);

      // Fast incremental skip check before chunking/embedding if unchanged
      if (mode === 'incremental') {
        const existing = await pgQuery(
          'SELECT content_hash, is_deleted FROM documents WHERE source_id = $1 AND external_id = $2',
          [sourceRow.id, doc.externalId]
        );
        if (
          existing.rows.length > 0 &&
          existing.rows[0].content_hash === doc.contentHash &&
          !existing.rows[0].is_deleted
        ) {
          stats.documentsUnchanged += 1;
          continue;
        }
      }

      await jobQueue.updateStatus(job.id, 'chunking');
      const chunkResult =
        doc.docType === 'code'
          ? chunkCodeDocument({
              documentKey: `${sourceRow.source_key}:${doc.externalId}`,
              code: doc.rawText,
              language: doc.language,
              title: doc.title,
            })
          : chunkStructuredDocument({
              documentKey: `${sourceRow.source_key}:${doc.externalId}`,
              pages: doc.pages,
              rawText: doc.rawText,
              docType: doc.docType,
            });

      await jobQueue.updateStatus(job.id, 'embedding');
      const texts = chunkResult.childChunks.map((c) => c.content);
      const vectors = texts.length > 0 ? await embeddingProvider.embedDocuments(texts, options.onProgress) : [];

      const enrichedChunks = chunkResult.childChunks.map((chunk, idx) => ({
        ...chunk,
        embeddingModel: embMeta.modelName,
        embeddingModelVersion: embMeta.modelVersion,
        embedding: vectors[idx],
      }));

      await jobQueue.updateStatus(job.id, 'indexing');
      const upsertRes = await vectorStore.upsertDocumentWithChunks({
        sourceId: sourceRow.id,
        externalId: doc.externalId,
        title: doc.title,
        docType: doc.docType,
        contentHash: doc.contentHash,
        language: doc.language,
        difficulty: doc.difficulty,
        topics: doc.topics,
        sourceUrl: doc.sourceUrl,
        metadata: doc.metadata,
        parentSections: chunkResult.parentSections,
        chunks: enrichedChunks,
      });

      if (upsertRes.status === 'inserted') stats.documentsInserted += 1;
      else if (upsertRes.status === 'updated') stats.documentsUpdated += 1;
      else stats.documentsUnchanged += 1;
      stats.chunksEmbedded += upsertRes.chunksUpserted;
    }

    if (options.softDeleteMissing && activeExternalIds.length > 0) {
      stats.documentsSoftDeleted = await vectorStore.softDeleteStaleDocuments(sourceRow.id, activeExternalIds);
    }

    const checkpointHash = sha256(activeExternalIds.sort().join('|'));
    await pgQuery(
      `INSERT INTO sync_checkpoints (source_id, cursor_state, last_hash, items_processed, updated_at)
       VALUES ($1, $2::jsonb, $3, $4, NOW())
       ON CONFLICT (source_id) DO UPDATE SET
         cursor_state = EXCLUDED.cursor_state,
         last_hash = EXCLUDED.last_hash,
         items_processed = EXCLUDED.items_processed,
         updated_at = NOW()`,
      [sourceRow.id, JSON.stringify({ lastMode: mode }), checkpointHash, stats.documentsFetched]
    );

    await pgQuery('UPDATE sources SET last_synced_at = NOW(), updated_at = NOW() WHERE id = $1', [sourceRow.id]);
    await jobQueue.updateStatus(job.id, 'completed', { stats });

    logger.info({ event: 'ingestion_completed', jobId: job.id, ...stats });
    return { jobId: job.id, sourceId: sourceRow.id, stats };
  } catch (err) {
    await jobQueue.updateStatus(job.id, 'failed', { stats, errorMessage: err.message });
    logger.error({ event: 'ingestion_failed', jobId: job.id, error: err.message });
    throw err;
  }
}

export async function runDefaultSeedIngestion(options = {}) {
  return runIngestionForSource(
    {
      sourceKey: 'seed-dsa-pdf',
      name: 'DSA Reference Textbook (docs/dsa.pdf)',
      sourceType: 'pdf',
      connectorType: 'pdf',
      uri: './docs/dsa.pdf',
      license: 'local-educational',
      attribution: 'Seed DSA PDF Document',
      topics: ['arrays', 'linked-lists', 'trees', 'graphs', 'sorting', 'searching', 'dynamic-programming'],
    },
    options
  );
}
