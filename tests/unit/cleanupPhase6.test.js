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

describe('Fix 6.2: PDFs are read with pdf-parse directly (no @langchain/community)', () => {
  it('the PDF connector does not use @langchain/community', () => {
    const src = readFileSync(new URL('../../ingestion/connectors/pdfConnector.js', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /@langchain\/community/);
  });

  it('docs/dsa.pdf gives exactly the same pages and text as the old LangChain loader', async () => {
    const { createHash } = await import('node:crypto');
    const { fileURLToPath } = await import('node:url');
    const { PdfSourceConnector } = await import('../../ingestion/connectors/pdfConnector.js');
    const uri = fileURLToPath(new URL('../../docs/dsa.pdf', import.meta.url));
    const [doc] = await new PdfSourceConnector({ uri, name: 'dsa.pdf' }).fetchDocuments();
    // Recorded from the previous PDFLoader-based connector on the same file.
    assert.equal(doc.pages.length, 112);
    assert.equal(doc.pages.reduce((n, p) => n + p.text.length, 0), 145970);
    assert.equal(doc.pages[0].pageNumber, 1);
    assert.equal(createHash('sha256').update(doc.pages[0].text).digest('hex').slice(0, 16), '1c16e1f81013580d');
    assert.equal(doc.metadata.totalPages, 112);
  });

  it('unused packages are no longer dependencies', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    for (const name of ['@langchain/pinecone', '@langchain/textsplitters', '@langchain/community']) {
      assert.equal(pkg.dependencies[name], undefined, `${name} removed`);
    }
  });
});
