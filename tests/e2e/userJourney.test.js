import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../../backend/server.js';
import { closePool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

// The app opens a Postgres pool and a Redis client; close both so the test process can exit.
after(async () => {
  await closePool();
  await cacheService.close();
});
import { DsaApplicationService } from '../../services/dsaService.js';
import { LocalHashEmbeddingProvider } from '../../ingestion/embeddings/embeddingProvider.js';
import { fuseRrfResults, rerankAndDiversify } from '../../db/vectorStore.js';

describe('E2E Test: Complete User Journey (Query -> Retrieval -> Validation -> Response)', () => {
  it('completes end-to-end user journey over HTTP using shared DsaApplicationService', async () => {
    const emb = new LocalHashEmbeddingProvider();
    const inMemoryDocs = [
      {
        id: 'c1',
        documentId: 'doc-1',
        chunkKey: 'chk-bst',
        citationId: 'seed-dsa-pdf:chk-bst',
        title: 'DSA Textbook',
        heading: 'Binary Search Tree',
        content: 'BST insertion takes O(log N) on balanced trees and O(N) worst case.',
        parentContent: 'Chapter 4: Binary Search Trees. Insertion, deletion, traversal.',
      },
    ];

    const fakeStore = {
      async hybridSearch(queryText) {
        const scored = inMemoryDocs.map((d, i) => ({ ...d, similarity: 0.9 - i * 0.1, lexicalScore: 0.8 }));
        const fused = fuseRrfResults(scored, scored);
        return rerankAndDiversify(fused, queryText, { finalTopK: 4 }).map((m, idx) => ({ ...m, rank: idx + 1 }));
      },
      async getStats() {
        return { backend: 'pgvector', dimension: 768, totalRecordCount: 1, documentsCount: 1, problemsCount: 5 };
      },
    };

    const fakeLlm = {
      async generate({ systemInstruction }) {
        if (systemInstruction.includes('Synthesizer')) {
          return {
            text: 'BST insertion runs in O(log N) average time [seed-dsa-pdf:chk-bst].',
            tokens: 90,
            model: 'mock-gemini',
          };
        }
        return { text: '{}', tokens: 20, model: 'mock-gemini' };
      },
      async generateStructured({ schema, fallbackValue }) {
        return { data: schema.parse(fallbackValue || {}), tokens: 40, model: 'mock-gemini' };
      },
    };

    const service = new DsaApplicationService({
      vectorStore: fakeStore,
      embeddingProvider: emb,
      llmHarness: fakeLlm,
      checkpointer: {
        async ensureConversation() {},
        async loadLatestCheckpoint() { return null; },
        async saveCheckpoint() { return 'ckpt-e2e'; },
        async recordTurn() {},
      },
    });

    const app = createApp(service, { authMode: 'optional', checkDatabaseHealth: async () => ({ healthy: true, pgvectorInstalled: true }) });
    const server = app.listen(0);
    try {
      const port = server.address().port;

      const chatRes = await fetch(`http://127.0.0.1:${port}/api/v1/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Explain BST insertion complexity', language: 'python' }),
      });
      assert.equal(chatRes.status, 200);
      const chatJson = await chatRes.json();
      assert.ok(chatJson.answer.includes('[seed-dsa-pdf:chk-bst]'));
      assert.equal(chatJson.citations.length, 1);

      const valRes = await fetch(`http://127.0.0.1:${port}/api/v1/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'def solve(x): return x', language: 'python', execute: true }),
      });
      assert.equal(valRes.status, 200);
      const valJson = await valRes.json();
      assert.equal(valJson.executionStatus, 'disabled');
    } finally {
      server.close();
    }
  });
});
