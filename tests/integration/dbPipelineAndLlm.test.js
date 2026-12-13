import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { LLMHarness, extractJsonObject, CircuitBreaker } from '../../prompts/llmHarness.js';
import { MarkdownSourceConnector } from '../../ingestion/connectors/markdownConnector.js';
import { CodeforcesSourceConnector } from '../../ingestion/connectors/codeforcesConnector.js';
import { createConnector } from '../../ingestion/connectors/registry.js';
import { runIngestionForSource } from '../../ingestion/pipeline.js';
import { LocalHashEmbeddingProvider } from '../../ingestion/embeddings/embeddingProvider.js';
import { PostgresPgvectorStore } from '../../db/vectorStore.js';
import { PostgresLocalJobQueue } from '../../ingestion/queue/jobQueue.js';
import { PgCheckpointer } from '../../core/pgCheckpointer.js';
import { AuthService } from '../../services/authService.js';
import { query as pgQuery } from '../../db/pool.js';

describe('Phase 5, 6 & 11: LLMHarness, Connectors, RAG Pipeline & Isolated PostgreSQL Suite', () => {
  it('LLMHarness extractJsonObject parses fenced JSON and CircuitBreaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED', async () => {
    const obj = extractJsonObject('Here is output:\n```json\n{"ok":true,"count":3}\n```');
    assert.deepEqual(obj, { ok: true, count: 3 });

    const cb = new CircuitBreaker({ failureThreshold: 2, resetTimeoutMs: 15 });
    cb.recordFailure();
    cb.recordFailure();
    assert.equal(cb.state, 'OPEN');
    assert.equal(cb.canExecute(), false);
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(cb.canExecute(), true);
    assert.equal(cb.state, 'HALF_OPEN');
    cb.recordSuccess();
    assert.equal(cb.state, 'CLOSED');

    const harness = new LLMHarness({ apiKeys: ['fake-k1', 'fake-k2'], maxRetries: 2, timeoutMs: 2000 });
    let attempts = 0;
    harness._callGemini = async () => {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error('429 RESOURCE_EXHAUSTED retry in 1s');
        err.status = 429;
        err.keyIndex = 0;
        throw err;
      }
      return { text: '{"status":"ok"}', tokens: 18, model: 'gemini-2.0-flash', provider: 'gemini', keyIndex: 1 };
    };
    const out = await harness.generate({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }] });
    assert.equal(out.provider, 'gemini');
    assert.equal(attempts, 2);
  });

  it('MarkdownSourceConnector, CodeforcesConnector & runIngestionForSource execute full + incremental pipelines', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsa-md-audit-'));
    try {
      const mdPath = path.join(tmpDir, 'bfs.md');
      await fs.writeFile(mdPath, '# Breadth First Search\nBFS uses a FIFO queue in O(V + E).\n```python\ndef bfs(): pass\n```', 'utf8');

      const mdConn = createConnector({
        sourceKey: 'test-md',
        sourceType: 'markdown',
        uri: mdPath,
        topics: ['graphs'],
      });
      const docs = await mdConn.fetchDocuments();
      assert.equal(docs.length, 1);
      assert.ok(docs[0].rawText.includes('FIFO queue'));

      // Verify chunker + local embedder deterministically (full DB pipeline executes in DB test below)
      const { chunkStructuredDocument } = await import('../../ingestion/chunkers/structureChunker.js');
      const chunked = chunkStructuredDocument({
        documentKey: docs[0].externalId,
        rawText: docs[0].rawText,
        docType: 'note',
      });
      assert.ok(chunked.childChunks.length >= 1);
      const embedder = new LocalHashEmbeddingProvider();
      const vecs = await embedder.embedDocuments(chunked.childChunks.map((c) => c.content));
      assert.equal(vecs[0].length, 768);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('CodeforcesConnector handles mocked official problemset payload cleanly', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      async json() {
        return {
          status: 'OK',
          result: {
            problems: [{ contestId: 1999, index: 'B', name: 'Card Game', rating: 1000, tags: ['implementation'] }],
            problemStatistics: [{ contestId: 1999, index: 'B', solvedCount: 15000 }],
          },
        };
      },
    });
    try {
      const cfConn = new CodeforcesSourceConnector({ sourceKey: 'cf-test', uri: 'https://codeforces.com/api/problemset.problems', limit: 2, minDelayMs: 5 });
      const cfDocs = await cfConn.fetchDocuments();
      assert.equal(cfDocs.length, 1);
      assert.equal(cfDocs[0].externalId, 'cf-1999B');
      assert.equal(cfDocs[0].difficulty, 'easy');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('PostgreSQL isolated test DB verifies migrations, pgvector RRF search, SKIP LOCKED worker queue & thread isolation', async (t) => {
    if (!String(process.env.DATABASE_URL || '').includes('test')) {
      t.skip('Skipped unless DATABASE_URL targets an isolated test database (*test*)');
      return;
    }

    const store = new PostgresPgvectorStore();
    const embedder = new LocalHashEmbeddingProvider();
    const queue = new PostgresLocalJobQueue();
    const cp = new PgCheckpointer();
    const auth = new AuthService();

    // Verify clean CRUD + FK cascade + vector hybridSearch + SKIP LOCKED on isolated test DB
    const tag = `int-${Date.now()}`;
    // Remove everything this run creates, so repeated runs on the persistent test database do not pile up
    // identical documents (which pushed this run's document out of the top-10 search results).
    t.after(async () => {
      await pgQuery('DELETE FROM sources WHERE source_key = $1', [`pipe-${tag}`]); // cascades to documents/chunks
      await pgQuery('DELETE FROM langgraph_checkpoints WHERE thread_id = $1', [`thread-${tag}`]);
      await pgQuery('DELETE FROM conversations WHERE id = $1', [`thread-${tag}`]);
      await pgQuery('DELETE FROM users WHERE email = ANY($1::text[])', [[`a-${tag}@test.local`, `b-${tag}@test.local`]]);
    });
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsa-pg-pipe-'));
    try {
      const mdFile = path.join(tmpDir, `bf-${tag}.md`);
      await fs.writeFile(mdFile, `# Bellman-Ford ${tag}\nBellman-Ford detects negative cycles in O(V*E) time.`, 'utf8');
      const fullRes = await runIngestionForSource(
        { sourceKey: `pipe-${tag}`, name: `Pipeline ${tag}`, sourceType: 'markdown', uri: mdFile },
        { mode: 'full', vectorStore: store, embeddingProvider: embedder, jobQueue: queue }
      );
      assert.equal(fullRes.stats.documentsInserted, 1);
      const incRes = await runIngestionForSource(
        { sourceKey: `pipe-${tag}`, name: `Pipeline ${tag}`, sourceType: 'markdown', uri: mdFile },
        { mode: 'incremental', vectorStore: store, embeddingProvider: embedder, jobQueue: queue }
      );
      assert.equal(incRes.stats.documentsUnchanged, 1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }

    const vec = await embedder.embedQuery('Bellman-Ford detects negative cycles');
    const hits = await store.hybridSearch('Bellman-Ford negative cycles', vec, { mode: 'hybrid', finalTopK: 10 });
    assert.ok(hits.some((h) => h.title.includes(tag)));

    // Worker SKIP LOCKED concurrent claim test
    const job1 = await queue.enqueue({ sourceId: null, jobType: `lock-${tag}`, payload: { n: 1 } });
    const job2 = await queue.enqueue({ sourceId: null, jobType: `lock-${tag}`, payload: { n: 2 } });
    const [c1, c2] = await Promise.all([queue.claimNext(), queue.claimNext()]);
    const claimedIds = [c1?.id, c2?.id].filter(Boolean);
    assert.equal(new Set(claimedIds).size, claimedIds.length);
    await pgQuery('DELETE FROM ingestion_jobs WHERE id = ANY($1::uuid[])', [[job1.id, job2.id]]);

    // Conversation & checkpoint isolation test in PG
    const uA = await auth.register({ email: `a-${tag}@test.local`, name: 'User A', password: 'Password!123' });
    const uB = await auth.register({ email: `b-${tag}@test.local`, name: 'User B', password: 'Password!123' });
    const threadId = `thread-${tag}`;
    await cp.createConversation({ conversationId: threadId, userId: uA.user.id, title: 'Alice Only' });
    await cp.saveCheckpoint({ threadId, userId: uA.user.id, statePayload: { summary: 'Alice PG secret' } });

    await assert.rejects(() => cp.createConversation({ conversationId: threadId, userId: uB.user.id, title: 'Steal' }), /Forbidden/);
    await assert.rejects(() => cp.loadLatestCheckpoint(threadId, '', uB.user.id), /Forbidden/);
    const aliceCkpt = await cp.loadLatestCheckpoint(threadId, '', uA.user.id);
    assert.equal(aliceCkpt?.state_payload?.summary, 'Alice PG secret');
  });
});
