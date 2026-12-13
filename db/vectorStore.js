import crypto from 'node:crypto';
import { Pinecone } from '@pinecone-database/pinecone';
import config from '../config/index.js';
import { query as pgQuery, withTransaction } from './pool.js';
import { logger } from '../core/utils/logger.js';

export function formatPgVector(vector) {
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error('Vector must be a non-empty numeric array');
  }
  return `[${vector.map((n) => Number(n)).join(',')}]`;
}

export function sha256(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

/**
 * Pure Reciprocal Rank Fusion (RRF) combining dense semantic and sparse lexical rankings.
 */
export function fuseRrfResults(denseHits = [], lexicalHits = [], { rrfK = 60, denseWeight = 1.0, lexicalWeight = 1.0 } = {}) {
  const byId = new Map();

  denseHits.forEach((hit, idx) => {
    const rank = idx + 1;
    const score = denseWeight * (1 / (rrfK + rank));
    byId.set(hit.id, {
      ...hit,
      denseRank: rank,
      denseScore: hit.similarity ?? hit.score ?? 0,
      lexicalRank: null,
      lexicalScore: 0,
      rrfScore: score,
    });
  });

  lexicalHits.forEach((hit, idx) => {
    const rank = idx + 1;
    const score = lexicalWeight * (1 / (rrfK + rank));
    const existing = byId.get(hit.id);
    if (existing) {
      existing.lexicalRank = rank;
      existing.lexicalScore = hit.lexicalScore ?? hit.score ?? 0;
      existing.rrfScore += score;
    } else {
      byId.set(hit.id, {
        ...hit,
        denseRank: null,
        denseScore: 0,
        lexicalRank: rank,
        lexicalScore: hit.lexicalScore ?? hit.score ?? 0,
        rrfScore: score,
      });
    }
  });

  return Array.from(byId.values()).sort((a, b) => b.rrfScore - a.rrfScore);
}

/**
 * Lightweight deterministic lexical-overlap reranker + near-duplicate / diversity filter.
 */
export function rerankAndDiversify(candidates, queryText, { finalTopK = 6, maxPerDocument = 3, enableRerank = true } = {}) {
  const queryTerms = new Set(
    String(queryText || '')
      .toLowerCase()
      .replace(/[^a-z0-9_+#\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1)
  );

  const rescored = candidates.map((item) => {
    let rerankBoost = 0;
    if (enableRerank && queryTerms.size > 0) {
      const hay = `${item.title || ''} ${item.heading || ''} ${item.content || ''}`.toLowerCase();
      let matched = 0;
      for (const term of queryTerms) {
        if (hay.includes(term)) matched += 1;
      }
      rerankBoost = (matched / queryTerms.size) * 0.015;
    }
    return {
      ...item,
      finalScore: (item.rrfScore ?? item.denseScore ?? item.lexicalScore ?? 0) + rerankBoost,
    };
  });

  rescored.sort((a, b) => b.finalScore - a.finalScore);

  const selected = [];
  const seenHashes = new Set();
  const perDocCount = new Map();

  for (const item of rescored) {
    const contentKey = item.contentHash || sha256((item.content || '').slice(0, 240).toLowerCase());
    if (seenHashes.has(contentKey)) continue;

    const docKey = item.documentId || item.title || 'unknown';
    const count = perDocCount.get(docKey) || 0;
    if (count >= maxPerDocument) continue;

    seenHashes.add(contentKey);
    perDocCount.set(docKey, count + 1);
    selected.push(item);

    if (selected.length >= finalTopK) break;
  }

  return selected;
}

export function buildMetadataFilterSql(filters = {}, startIdx = 1) {
  const clauses = ['c.is_deleted = FALSE', 'd.is_deleted = FALSE'];
  const params = [];
  let idx = startIdx;

  // Strict tenant-scoped visibility enforcement: shared corpus OR owned private notes
  if (filters.visibility === 'private' && filters.userId && filters.userId !== 'anonymous') {
    clauses.push(`(d.visibility = 'private' AND d.owner_user_id = $${idx++})`);
    params.push(filters.userId);
  } else if (filters.userId && filters.userId !== 'anonymous') {
    clauses.push(`(d.visibility = 'shared' OR d.visibility IS NULL OR (d.visibility = 'private' AND d.owner_user_id = $${idx++}))`);
    params.push(filters.userId);
  } else {
    clauses.push(`(d.visibility = 'shared' OR d.visibility IS NULL)`);
  }

  if (filters.docType) {
    clauses.push(`d.doc_type = $${idx++}`);
    params.push(filters.docType);
  }
  if (filters.language) {
    clauses.push(`(d.language = $${idx} OR d.language IS NULL OR d.language = 'agnostic')`);
    params.push(filters.language);
    idx += 1;
  }
  if (filters.difficulty) {
    clauses.push(`d.difficulty = $${idx++}`);
    params.push(filters.difficulty);
  }
  if (filters.sourceType) {
    clauses.push(`s.source_type = $${idx++}`);
    params.push(filters.sourceType);
  }
  if (filters.embeddingModel) {
    clauses.push(`c.embedding_model = $${idx++}`);
    params.push(filters.embeddingModel);
  }
  if (filters.version != null) {
    clauses.push(`d.version = $${idx++}`);
    params.push(Number(filters.version));
  }
  if (Array.isArray(filters.topics) && filters.topics.length > 0) {
    clauses.push(`d.topics ?| $${idx++}::text[]`);
    params.push(filters.topics);
  }

  return {
    whereSql: clauses.join(' AND '),
    params,
    nextIdx: idx,
  };
}

export function buildSanitizedTsQuery(queryText) {
  const stopWords = new Set(['the', 'and', 'for', 'with', 'how', 'does', 'what', 'why', 'when', 'where', 'this', 'that', 'from', 'into', 'about', 'explain', 'please', 'using']);
  const tokens = Array.from(
    new Set(
      String(queryText || '')
        .toLowerCase()
        .replace(/[^a-z0-9_\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2 && !stopWords.has(t))
    )
  ).slice(0, 12);

  if (tokens.length === 0) {
    const fallback = String(queryText || '')
      .toLowerCase()
      .replace(/[^a-z0-9_\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 6);
    return fallback.join(' | ');
  }
  return tokens.join(' | ');
}

export class PostgresPgvectorStore {
  constructor(dbQuery = pgQuery) {
    this.dbQuery = dbQuery;
  }

  async ensureSource({ sourceKey, name, sourceType, connectorType, uri, license = 'unspecified', attribution = '', sourceConfig = {} }) {
    const res = await this.dbQuery(
      `INSERT INTO sources (source_key, name, source_type, connector_type, uri, license, attribution, config, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'active')
       ON CONFLICT (source_key) DO UPDATE SET
         name = EXCLUDED.name,
         source_type = EXCLUDED.source_type,
         connector_type = EXCLUDED.connector_type,
         uri = EXCLUDED.uri,
         license = EXCLUDED.license,
         attribution = EXCLUDED.attribution,
         config = EXCLUDED.config,
         updated_at = NOW()
       RETURNING *`,
      [sourceKey, name, sourceType, connectorType, uri, license, attribution, JSON.stringify(sourceConfig)]
    );
    return res.rows[0];
  }

  async upsertDocumentWithChunks({
    sourceId,
    externalId,
    title,
    docType = 'concept',
    contentHash,
    language = 'agnostic',
    difficulty = null,
    topics = [],
    sourceUrl = null,
    metadata = {},
    ownerUserId = null,
    visibility = 'shared',
    parentSections = [],
    chunks = [],
  }) {
    return withTransaction(async (client) => {
      const existingRes = await client.query(
        'SELECT id, content_hash, version, is_deleted FROM documents WHERE source_id = $1 AND external_id = $2',
        [sourceId, externalId]
      );

      if (existingRes.rows.length > 0 && existingRes.rows[0].content_hash === contentHash && !existingRes.rows[0].is_deleted) {
        return {
          status: 'unchanged',
          documentId: existingRes.rows[0].id,
          version: existingRes.rows[0].version,
          chunksUpserted: 0,
        };
      }

      const nextVersion = existingRes.rows.length > 0 ? existingRes.rows[0].version + 1 : 1;

      const docRes = await client.query(
        `INSERT INTO documents (
           source_id, external_id, title, doc_type, content_hash, version,
           language, difficulty, topics, source_url, metadata, owner_user_id, visibility, is_deleted, retrieved_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11::jsonb, $12, $13, FALSE, NOW())
         ON CONFLICT (source_id, external_id) DO UPDATE SET
           title = EXCLUDED.title,
           doc_type = EXCLUDED.doc_type,
           content_hash = EXCLUDED.content_hash,
           version = $6,
           language = EXCLUDED.language,
           difficulty = EXCLUDED.difficulty,
           topics = EXCLUDED.topics,
           source_url = EXCLUDED.source_url,
           metadata = EXCLUDED.metadata,
           owner_user_id = EXCLUDED.owner_user_id,
           visibility = EXCLUDED.visibility,
           is_deleted = FALSE,
           retrieved_at = NOW(),
           updated_at = NOW()
         RETURNING id, version`,
        [
          sourceId,
          externalId,
          title,
          docType,
          contentHash,
          nextVersion,
          language,
          difficulty,
          JSON.stringify(topics),
          sourceUrl,
          JSON.stringify(metadata),
          ownerUserId,
          visibility === 'private' ? 'private' : 'shared',
        ]
      );

      const documentId = docRes.rows[0].id;

      // Soft-delete previous chunks for this document before re-indexing active set
      await client.query('UPDATE chunks SET is_deleted = TRUE, updated_at = NOW() WHERE document_id = $1', [documentId]);

      const sectionIdByKey = new Map();
      for (const section of parentSections) {
        const secRes = await client.query(
          `INSERT INTO parent_sections (
             document_id, section_key, heading, section_order, page_start, page_end, content, token_count, metadata
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
           ON CONFLICT (document_id, section_key) DO UPDATE SET
             heading = EXCLUDED.heading,
             section_order = EXCLUDED.section_order,
             page_start = EXCLUDED.page_start,
             page_end = EXCLUDED.page_end,
             content = EXCLUDED.content,
             token_count = EXCLUDED.token_count,
             metadata = EXCLUDED.metadata
           RETURNING id`,
          [
            documentId,
            section.sectionKey,
            section.heading || '',
            section.sectionOrder ?? 0,
            section.pageStart ?? null,
            section.pageEnd ?? null,
            section.content,
            section.tokenCount ?? 0,
            JSON.stringify(section.metadata || {}),
          ]
        );
        sectionIdByKey.set(section.sectionKey, secRes.rows[0].id);
      }

      let chunksUpserted = 0;
      for (const chunk of chunks) {
        if (!Array.isArray(chunk.embedding) || chunk.embedding.length !== config.embeddingDimension) {
          throw new Error(
            `Embedding dimension mismatch for chunk ${chunk.chunkKey}: expected ${config.embeddingDimension}, got ${chunk.embedding?.length}`
          );
        }

        const parentSectionId = chunk.parentSectionKey ? sectionIdByKey.get(chunk.parentSectionKey) || null : null;
        await client.query(
          `INSERT INTO chunks (
             document_id, parent_section_id, chunk_key, chunk_index, chunk_type,
             content, content_hash, token_count, embedding_model, embedding_model_version,
             embedding_dim, embedding, metadata, is_deleted
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::vector, $13::jsonb, FALSE)
           ON CONFLICT (document_id, chunk_key) DO UPDATE SET
             parent_section_id = EXCLUDED.parent_section_id,
             chunk_index = EXCLUDED.chunk_index,
             chunk_type = EXCLUDED.chunk_type,
             content = EXCLUDED.content,
             content_hash = EXCLUDED.content_hash,
             token_count = EXCLUDED.token_count,
             embedding_model = EXCLUDED.embedding_model,
             embedding_model_version = EXCLUDED.embedding_model_version,
             embedding_dim = EXCLUDED.embedding_dim,
             embedding = EXCLUDED.embedding,
             metadata = EXCLUDED.metadata,
             is_deleted = FALSE,
             updated_at = NOW()`,
          [
            documentId,
            parentSectionId,
            chunk.chunkKey,
            chunk.chunkIndex,
            chunk.chunkType || 'prose',
            chunk.content,
            chunk.contentHash || sha256(chunk.content),
            chunk.tokenCount ?? 0,
            chunk.embeddingModel || config.embeddingModel,
            chunk.embeddingModelVersion || config.embeddingModelVersion,
            chunk.embedding.length,
            formatPgVector(chunk.embedding),
            JSON.stringify(chunk.metadata || {}),
          ]
        );
        chunksUpserted += 1;
      }

      return {
        status: existingRes.rows.length > 0 ? 'updated' : 'inserted',
        documentId,
        version: docRes.rows[0].version,
        chunksUpserted,
      };
    });
  }

  async denseSearch(queryEmbedding, { topK = config.retrievalDenseTopK, filters = {}, minSimilarity = config.retrievalMinSimilarity } = {}) {
    const vectorLiteral = formatPgVector(queryEmbedding);
    const { whereSql, params, nextIdx } = buildMetadataFilterSql(filters, 2);
    const sql = `
      SELECT
        c.id,
        c.document_id AS "documentId",
        c.parent_section_id AS "parentSectionId",
        c.chunk_key AS "chunkKey",
        c.chunk_index AS "chunkIndex",
        c.chunk_type AS "chunkType",
        c.content,
        c.content_hash AS "contentHash",
        c.metadata AS "chunkMetadata",
        d.title,
        d.doc_type AS "docType",
        d.language,
        d.difficulty,
        d.topics,
        d.source_url AS "sourceUrl",
        d.version,
        d.visibility,
        d.owner_user_id AS "ownerUserId",
        s.source_key AS "sourceKey",
        s.source_type AS "sourceType",
        ps.heading AS "heading",
        ps.content AS "parentContent",
        ps.page_start AS "pageStart",
        ps.page_end AS "pageEnd",
        (1 - (c.embedding <=> $1::vector)) AS similarity
      FROM chunks c
      JOIN documents d ON d.id = c.document_id
      JOIN sources s ON s.id = d.source_id
      LEFT JOIN parent_sections ps ON ps.id = c.parent_section_id
      WHERE ${whereSql}
        AND (1 - (c.embedding <=> $1::vector)) >= $${nextIdx}
      ORDER BY c.embedding <=> $1::vector ASC
      LIMIT $${nextIdx + 1}
    `;
    const res = await this.dbQuery(sql, [vectorLiteral, ...params, minSimilarity, topK]);
    return res.rows;
  }

  async lexicalSearch(queryText, { topK = config.retrievalLexicalTopK, filters = {} } = {}) {
    const tsQuery = buildSanitizedTsQuery(queryText);
    if (!tsQuery) return [];
    const { whereSql, params, nextIdx } = buildMetadataFilterSql(filters, 2);
    const sql = `
      SELECT
        c.id,
        c.document_id AS "documentId",
        c.parent_section_id AS "parentSectionId",
        c.chunk_key AS "chunkKey",
        c.chunk_index AS "chunkIndex",
        c.chunk_type AS "chunkType",
        c.content,
        c.content_hash AS "contentHash",
        c.metadata AS "chunkMetadata",
        d.title,
        d.doc_type AS "docType",
        d.language,
        d.difficulty,
        d.topics,
        d.source_url AS "sourceUrl",
        d.version,
        d.visibility,
        d.owner_user_id AS "ownerUserId",
        s.source_key AS "sourceKey",
        s.source_type AS "sourceType",
        ps.heading AS "heading",
        ps.content AS "parentContent",
        ps.page_start AS "pageStart",
        ps.page_end AS "pageEnd",
        ts_rank_cd(c.tsv, to_tsquery('english', $1)) AS "lexicalScore"
      FROM chunks c
      JOIN documents d ON d.id = c.document_id
      JOIN sources s ON s.id = d.source_id
      LEFT JOIN parent_sections ps ON ps.id = c.parent_section_id
      WHERE ${whereSql}
        AND c.tsv @@ to_tsquery('english', $1)
      ORDER BY "lexicalScore" DESC
      LIMIT $${nextIdx}
    `;
    const res = await this.dbQuery(sql, [tsQuery, ...params, topK]);
    return res.rows;
  }

  async hybridSearch(queryText, queryEmbedding, options = {}) {
    const mode = options.mode || 'hybrid'; // 'hybrid' | 'dense' | 'lexical'
    const denseTopK = options.denseTopK ?? config.retrievalDenseTopK;
    const lexicalTopK = options.lexicalTopK ?? config.retrievalLexicalTopK;
    const finalTopK = options.finalTopK ?? config.retrievalFinalTopK;
    const rrfK = options.rrfK ?? config.retrievalRrfK;
    const filters = options.filters || {};
    const enableRerank = options.enableRerank ?? config.enableRerank;
    const enableParentExpansion = options.enableParentExpansion ?? config.enableParentExpansion;

    let denseHits = [];
    let lexicalHits = [];

    if (mode === 'hybrid') {
      [denseHits, lexicalHits] = await Promise.all([
        queryEmbedding ? this.denseSearch(queryEmbedding, { topK: denseTopK, filters, minSimilarity: options.minSimilarity }) : [],
        this.lexicalSearch(queryText, { topK: lexicalTopK, filters }),
      ]);
    } else if (mode === 'dense' && queryEmbedding) {
      denseHits = await this.denseSearch(queryEmbedding, { topK: denseTopK, filters, minSimilarity: options.minSimilarity });
    } else if (mode === 'lexical') {
      lexicalHits = await this.lexicalSearch(queryText, { topK: lexicalTopK, filters });
    }

    const fused = fuseRrfResults(denseHits, lexicalHits, { rrfK });
    const ranked = rerankAndDiversify(fused.slice(0, options.candidateLimit ?? config.retrievalCandidateLimit), queryText, {
      finalTopK,
      enableRerank,
    });

    return ranked.map((hit, idx) => ({
      rank: idx + 1,
      id: hit.id,
      chunkKey: hit.chunkKey,
      citationId: `${hit.sourceKey || 'doc'}:${hit.chunkKey}`,
      documentId: hit.documentId,
      title: hit.title,
      heading: hit.heading || '',
      pageStart: hit.pageStart,
      pageEnd: hit.pageEnd,
      docType: hit.docType,
      chunkType: hit.chunkType,
      language: hit.language,
      difficulty: hit.difficulty,
      topics: hit.topics || [],
      sourceUrl: hit.sourceUrl,
      visibility: hit.visibility || 'shared',
      ownerUserId: hit.ownerUserId || null,
      content: hit.content,
      parentContent: enableParentExpansion ? hit.parentContent || null : null,
      denseScore: Number(hit.denseScore || 0),
      lexicalScore: Number(hit.lexicalScore || 0),
      rrfScore: Number(hit.rrfScore || 0),
      finalScore: Number(hit.finalScore || 0),
      metadata: hit.chunkMetadata || {},
    }));
  }

  async softDeleteStaleDocuments(sourceId, activeExternalIds = []) {
    const res = await this.dbQuery(
      `UPDATE documents
       SET is_deleted = TRUE, updated_at = NOW()
       WHERE source_id = $1 AND NOT (external_id = ANY($2::text[])) AND is_deleted = FALSE
       RETURNING id`,
      [sourceId, activeExternalIds]
    );
    if (res.rows.length > 0) {
      const ids = res.rows.map((r) => r.id);
      await this.dbQuery('UPDATE chunks SET is_deleted = TRUE, updated_at = NOW() WHERE document_id = ANY($1::uuid[])', [ids]);
    }
    return res.rows.length;
  }

  async listUserNotes(userId) {
    if (!userId || userId === 'anonymous') return [];
    const res = await this.dbQuery(
      `SELECT
         d.id,
         d.external_id AS "externalId",
         d.title,
         d.doc_type AS "docType",
         d.language,
         d.topics,
         d.visibility,
         d.version,
         d.created_at AS "createdAt",
         d.updated_at AS "updatedAt",
         COUNT(c.id) FILTER (WHERE c.is_deleted = FALSE)::int AS "chunkCount"
       FROM documents d
       LEFT JOIN chunks c ON c.document_id = d.id
       WHERE d.owner_user_id = $1 AND d.visibility = 'private' AND d.is_deleted = FALSE
       GROUP BY d.id
       ORDER BY d.updated_at DESC
       LIMIT 100`,
      [userId]
    );
    return res.rows;
  }

  async deleteUserNote({ documentId, userId }) {
    if (!userId || userId === 'anonymous' || !documentId) return { deleted: false };
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(documentId));
    return withTransaction(async (client) => {
      const docRes = await client.query(
        isUuid
          ? `UPDATE documents
             SET is_deleted = TRUE, updated_at = NOW()
             WHERE id = $1 AND owner_user_id = $2 AND visibility = 'private' AND is_deleted = FALSE
             RETURNING id, title`
          : `UPDATE documents
             SET is_deleted = TRUE, updated_at = NOW()
             WHERE external_id = $1 AND owner_user_id = $2 AND visibility = 'private' AND is_deleted = FALSE
             RETURNING id, title`,
        [documentId, userId]
      );
      if (docRes.rows.length === 0) return { deleted: false };
      await client.query('UPDATE chunks SET is_deleted = TRUE, updated_at = NOW() WHERE document_id = $1', [docRes.rows[0].id]);
      return { deleted: true, document: docRes.rows[0] };
    });
  }

  async getStats() {
    const [countsRes, modelRes] = await Promise.all([
      this.dbQuery(`
        SELECT
          (SELECT COUNT(*)::int FROM sources WHERE status = 'active') AS sources_count,
          (SELECT COUNT(*)::int FROM documents WHERE is_deleted = FALSE) AS documents_count,
          (SELECT COUNT(*)::int FROM parent_sections) AS parent_sections_count,
          (SELECT COUNT(*)::int FROM chunks WHERE is_deleted = FALSE) AS chunks_count,
          (SELECT COUNT(*)::int FROM dsa_problems) AS problems_count
      `),
      this.dbQuery(`
        SELECT embedding_model, embedding_dim, COUNT(*)::int AS count
        FROM chunks
        WHERE is_deleted = FALSE
        GROUP BY embedding_model, embedding_dim
      `),
    ]);

    const row = countsRes.rows[0] || {};
    return {
      backend: 'pgvector',
      indexName: 'postgresql.chunks',
      dimension: modelRes.rows[0]?.embedding_dim || config.embeddingDimension,
      totalRecordCount: row.chunks_count || 0,
      sourcesCount: row.sources_count || 0,
      documentsCount: row.documents_count || 0,
      parentSectionsCount: row.parent_sections_count || 0,
      problemsCount: row.problems_count || 0,
      embeddingModels: modelRes.rows,
    };
  }
}

export class PineconeVectorStore {
  constructor() {
    if (!config.pineconeApiKey) {
      throw new Error('PINECONE_API_KEY is required when VECTOR_STORE_BACKEND=pinecone');
    }
    this.pinecone = new Pinecone({ apiKey: config.pineconeApiKey });
    this.index = this.pinecone.Index(config.pineconeIndexName);
  }

  async hybridSearch(_queryText, queryEmbedding, options = {}) {
    const topK = options.finalTopK ?? config.retrievalFinalTopK;
    const res = await this.index.query({
      topK,
      vector: queryEmbedding,
      includeMetadata: true,
    });
    return (res.matches || []).map((m, idx) => ({
      rank: idx + 1,
      id: m.id,
      chunkKey: m.id,
      citationId: `pinecone:${m.id}`,
      title: m.metadata?.source || config.pineconeIndexName,
      heading: m.metadata?.heading || '',
      content: m.metadata?.text || '',
      parentContent: null,
      denseScore: Number(m.score || 0),
      lexicalScore: 0,
      rrfScore: Number(m.score || 0),
      finalScore: Number(m.score || 0),
      metadata: m.metadata || {},
    }));
  }

  async listUserNotes(userId) {
    if (!userId || userId === 'anonymous') return [];
    const res = await this.dbQuery(
      `SELECT
         d.id,
         d.external_id AS "externalId",
         d.title,
         d.doc_type AS "docType",
         d.language,
         d.topics,
         d.visibility,
         d.version,
         d.created_at AS "createdAt",
         d.updated_at AS "updatedAt",
         COUNT(c.id) FILTER (WHERE c.is_deleted = FALSE)::int AS "chunkCount"
       FROM documents d
       LEFT JOIN chunks c ON c.document_id = d.id
       WHERE d.owner_user_id = $1 AND d.visibility = 'private' AND d.is_deleted = FALSE
       GROUP BY d.id
       ORDER BY d.updated_at DESC
       LIMIT 100`,
      [userId]
    );
    return res.rows;
  }

  async deleteUserNote({ documentId, userId }) {
    if (!userId || userId === 'anonymous' || !documentId) return { deleted: false };
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(documentId));
    return withTransaction(async (client) => {
      const docRes = await client.query(
        isUuid
          ? `UPDATE documents
             SET is_deleted = TRUE, updated_at = NOW()
             WHERE id = $1 AND owner_user_id = $2 AND visibility = 'private' AND is_deleted = FALSE
             RETURNING id, title`
          : `UPDATE documents
             SET is_deleted = TRUE, updated_at = NOW()
             WHERE external_id = $1 AND owner_user_id = $2 AND visibility = 'private' AND is_deleted = FALSE
             RETURNING id, title`,
        [documentId, userId]
      );
      if (docRes.rows.length === 0) return { deleted: false };
      await client.query('UPDATE chunks SET is_deleted = TRUE, updated_at = NOW() WHERE document_id = $1', [docRes.rows[0].id]);
      return { deleted: true, document: docRes.rows[0] };
    });
  }

  async getStats() {
    const stats = await this.index.describeIndexStats();
    return {
      backend: 'pinecone',
      indexName: config.pineconeIndexName,
      dimension: stats.dimension || config.embeddingDimension,
      totalRecordCount: stats.totalRecordCount || 0,
      namespaces: stats.namespaces || {},
    };
  }
}

export function createVectorStore(backend = config.vectorStoreBackend) {
  if (backend === 'pinecone') {
    logger.info({ event: 'vector_store_selected', backend: 'pinecone' });
    return new PineconeVectorStore();
  }
  return new PostgresPgvectorStore();
}
