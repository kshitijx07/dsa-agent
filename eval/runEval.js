import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fuseRrfResults, rerankAndDiversify, PostgresPgvectorStore } from '../db/vectorStore.js';
import { checkDatabaseHealth, closePool } from '../db/pool.js';
import { LocalHashEmbeddingProvider, createEmbeddingProvider } from '../ingestion/embeddings/embeddingProvider.js';
import { chunkStructuredDocument } from '../ingestion/chunkers/structureChunker.js';
import { PdfSourceConnector } from '../ingestion/connectors/pdfConnector.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function cosineSimilarity(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / ((Math.sqrt(na) * Math.sqrt(nb)) || 1);
}

function lexicalOverlapScore(query, text) {
  const qTerms = String(query).toLowerCase().split(/\W+/).filter((w) => w.length > 1);
  const hay = String(text).toLowerCase();
  if (!qTerms.length) return 0;
  let hits = 0;
  for (const term of qTerms) {
    if (hay.includes(term)) hits += 1;
  }
  return hits / qTerms.length;
}

export function computeRetrievalMetrics(rankedItems, evalCase, k = 5) {
  const top = rankedItems.slice(0, k);
  const isRelevant = (item) => {
    const content = `${item.title || ''} ${item.heading || ''} ${item.content || ''}`.toLowerCase();
    const matchedKeywords = evalCase.expectedKeywords.filter((kw) => content.includes(kw.toLowerCase()));
    return matchedKeywords.length >= Math.min(2, evalCase.expectedKeywords.length);
  };

  const relFlags = top.map((item) => (isRelevant(item) ? 1 : 0));
  const relCount = relFlags.reduce((a, b) => a + b, 0);
  const firstRelIdx = relFlags.indexOf(1);

  const recallAtK = relCount > 0 ? 1 : 0;
  const precisionAtK = top.length > 0 ? relCount / top.length : 0;
  const mrr = firstRelIdx >= 0 ? 1 / (firstRelIdx + 1) : 0;

  let dcg = 0;
  relFlags.forEach((rel, i) => {
    if (rel > 0) dcg += 1 / Math.log2(i + 2);
  });
  const idealCount = Math.max(1, relCount);
  let idcg = 0;
  for (let i = 0; i < idealCount; i += 1) {
    idcg += 1 / Math.log2(i + 2);
  }
  const ndcg = relCount > 0 ? dcg / idcg : 0;

  return { recallAtK, precisionAtK, mrr, ndcg };
}

function averageMetrics(rows) {
  const n = rows.length || 1;
  const sum = rows.reduce(
    (acc, r) => ({
      recallAtK: acc.recallAtK + r.recallAtK,
      precisionAtK: acc.precisionAtK + r.precisionAtK,
      mrr: acc.mrr + r.mrr,
      ndcg: acc.ndcg + r.ndcg,
    }),
    { recallAtK: 0, precisionAtK: 0, mrr: 0, ndcg: 0 }
  );
  return {
    recallAt5: Number((sum.recallAtK / n).toFixed(4)),
    precisionAt5: Number((sum.precisionAtK / n).toFixed(4)),
    mrr: Number((sum.mrr / n).toFixed(4)),
    ndcgAt5: Number((sum.ndcg / n).toFixed(4)),
  };
}

async function buildOfflineCorpus() {
  const curatedCorpus = [
    {
      id: 'seed-bst',
      documentId: 'doc-bst',
      title: 'Binary Search Tree',
      heading: 'BST Insertion & Complexity',
      content: 'Binary Search Tree (BST) insertion compares key with node: smaller goes left, larger goes right. Average time is O(log N) and worst-case skewed tree is O(N).',
    },
    {
      id: 'seed-bfs',
      documentId: 'doc-bfs',
      title: 'Breadth-First Search',
      heading: 'Unweighted Shortest Path',
      content: 'Breadth-First Search (BFS) uses a FIFO queue and visited set to explore vertices level by level, finding shortest path in unweighted graphs in O(V + E) time.',
    },
    {
      id: 'seed-dp',
      documentId: 'doc-dp',
      title: '0/1 Knapsack',
      heading: '1D Dynamic Programming Transition',
      content: 'For 0/1 Knapsack with weights and values and capacity W, iterate capacity backwards with dp[w] = max(dp[w], dp[w-wt] + val) in O(N * W) time and O(W) space.',
    },
    {
      id: 'seed-qs',
      documentId: 'doc-qs',
      title: 'QuickSort',
      heading: 'Partitioning & Worst Case',
      content: 'QuickSort chooses a pivot and runs partition in-place. Average time O(N log N), stack space O(log N), worst-case O(N^2) when pivot is smallest/largest.',
    },
    {
      id: 'seed-bs',
      documentId: 'doc-bs',
      title: 'Binary Search',
      heading: 'Boundaries & Overflow',
      content: 'Binary Search computes mid = left + floor((right - left) / 2) to avoid integer overflow and checks empty array before running in O(log N).',
    },
    {
      id: 'seed-hash',
      documentId: 'doc-hash',
      title: 'Hash Tables',
      heading: 'Collision Resolution',
      content: 'Hash Table provides O(1) expected lookup. Collisions are resolved via separate chaining linked lists or open addressing linear probing.',
    },
  ];

  // Also include chunked pages from ./docs/dsa.pdf if present on disk
  try {
    const connector = new PdfSourceConnector({ uri: './docs/dsa.pdf', name: 'dsa.pdf' });
    const docs = await connector.fetchDocuments();
    for (const d of docs) {
      const { childChunks } = chunkStructuredDocument({
        documentKey: d.externalId,
        pages: d.pages,
        rawText: d.rawText,
      });
      childChunks.forEach((c) => {
        curatedCorpus.push({
          id: c.chunkKey,
          documentId: d.externalId,
          title: d.title,
          heading: c.metadata?.heading || '',
          content: c.content,
          contentHash: c.contentHash,
        });
      });
    }
  } catch {
    // Fallback cleanly to curatedCorpus only
  }

  return curatedCorpus;
}

export async function runRetrievalEvaluation({ offline = true } = {}) {
  const datasetPath = path.join(__dirname, 'goldenDataset.json');
  const golden = JSON.parse(await fs.readFile(datasetPath, 'utf8'));

  const dbHealth = offline ? { healthy: false } : await checkDatabaseHealth();
  const useLive = !offline && dbHealth.healthy && dbHealth.pgvectorInstalled;

  const modes = ['dense', 'lexical', 'hybrid'];
  const report = {
    evaluatedAt: new Date().toISOString(),
    environment: useLive ? 'live-postgres-pgvector' : 'offline-deterministic-corpus',
    datasetSize: golden.length,
    modes: {},
  };

  if (useLive) {
    const store = new PostgresPgvectorStore();
    const emb = createEmbeddingProvider();
    for (const mode of modes) {
      const perQuery = [];
      for (const item of golden) {
        const vec = mode === 'lexical' ? null : await emb.embedQuery(item.query);
        const hits = await store.hybridSearch(item.query, vec, { mode, finalTopK: 5 });
        perQuery.push(computeRetrievalMetrics(hits, item, 5));
      }
      report.modes[mode] = averageMetrics(perQuery);
    }
  } else {
    const corpus = await buildOfflineCorpus();
    const emb = new LocalHashEmbeddingProvider();
    const corpusVecs = await emb.embedDocuments(corpus.map((c) => c.content));

    for (const mode of modes) {
      const perQuery = [];
      for (const item of golden) {
        const qVec = await emb.embedQuery(item.query);

        const denseScored = corpus
          .map((c, idx) => ({ ...c, similarity: cosineSimilarity(qVec, corpusVecs[idx]) }))
          .sort((a, b) => b.similarity - a.similarity)
          .slice(0, 12);

        const lexicalScored = corpus
          .map((c) => ({ ...c, lexicalScore: lexicalOverlapScore(item.query, `${c.title} ${c.heading} ${c.content}`) }))
          .filter((c) => c.lexicalScore > 0)
          .sort((a, b) => b.lexicalScore - a.lexicalScore)
          .slice(0, 12);

        let finalHits = [];
        if (mode === 'dense') {
          finalHits = denseScored.slice(0, 5);
        } else if (mode === 'lexical') {
          finalHits = lexicalScored.slice(0, 5);
        } else {
          const fused = fuseRrfResults(denseScored, lexicalScored, { rrfK: 60 });
          finalHits = rerankAndDiversify(fused, item.query, { finalTopK: 5, enableRerank: true });
        }
        perQuery.push(computeRetrievalMetrics(finalHits, item, 5));
      }
      report.modes[mode] = averageMetrics(perQuery);
    }
  }

  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const offline = process.argv.includes('--offline') || !process.argv.includes('--live');
  runRetrievalEvaluation({ offline })
    .then(async (report) => {
      console.log('📊 Retrieval Evaluation Report:\n', JSON.stringify(report, null, 2));
      await closePool();
    })
    .catch(async (err) => {
      console.error('❌ Evaluation failed:', err.message);
      await closePool();
      process.exit(1);
    });
}
