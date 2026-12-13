// Phase 6 cleanup regression tests.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

describe('Fix 6.1: the broken Pinecone runtime backend is gone', () => {
  it('VECTOR_STORE_BACKEND=pinecone is refused at start-up with a clear message', async () => {
    const { loadConfig } = await import('../../config/index.js');
    assert.throws(() => loadConfig({ VECTOR_STORE_BACKEND: 'pinecone' }), /pgvector/);
    assert.equal(loadConfig({}).vectorStoreBackend, 'pgvector');
  });

  it('the vector store module no longer exports a Pinecone store', async () => {
    const mod = await import('../../db/vectorStore.js');
    assert.equal(mod.PineconeVectorStore, undefined);
    assert.doesNotMatch(readFileSync(new URL('../../db/vectorStore.js', import.meta.url), 'utf8'), /@pinecone-database/);
  });
});
