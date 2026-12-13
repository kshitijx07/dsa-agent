// M11: opening a problem must not make one embedding call per un-embedded problem while the user waits.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { DsaApplicationService } from '../../services/dsaService.js';
import { checkDatabaseHealth, closePool, query } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

const db = await checkDatabaseHealth().catch(() => ({ healthy: false }));
const skip = db.healthy ? false : 'test database not available (see .env.test.example)';
const prefix = `m11-${Date.now()}`;

after(async () => {
  if (db.healthy) await query('DELETE FROM dsa_problems WHERE problem_key LIKE $1', [`${prefix}%`]);
  await closePool();
  await cacheService.close();
});

describe('M11: similar problems without a stored embedding do not block the request', { skip }, () => {
  it('one embedding call while the user waits; missing ones are filled in later, a few at a time', async () => {
    for (let i = 0; i < 8; i++) {
      await query(
        `INSERT INTO dsa_problems (problem_key, title, difficulty, topics, statement) VALUES ($1, $2, 'medium', '["m11-topic"]'::jsonb, $3)`,
        [`${prefix}-${i}`, `M11 problem ${i}`, `Statement ${i} about m11 things`]
      );
    }
    const embedder = { calls: 0, async embedQuery() { this.calls += 1; return new Array(768).fill(0).map((_, k) => ((k * 7 + this.calls) % 13) / 13); } };
    const service = new DsaApplicationService({ embeddingProvider: embedder });

    const similar = await service.findSimilarProblems({
      problemKey: `${prefix}-0`, targetStatement: 'Statement about m11 things', topics: ['m11-topic'], limit: 3,
    });
    assert.equal(embedder.calls, 1, 'only the query itself is embedded before answering');
    assert.ok(similar.some((p) => p.problem_key.startsWith(prefix)), 'un-embedded problems still show up by shared topic');

    await service.embeddingBackfill;
    assert.ok(embedder.calls - 1 <= 5, `background fill is capped (made ${embedder.calls - 1})`);
    const filled = await query('SELECT count(*)::int AS n FROM dsa_problems WHERE problem_key LIKE $1 AND statement_embedding IS NOT NULL', [`${prefix}%`]);
    assert.ok(filled.rows[0].n >= 1, 'some missing embeddings were stored for next time');
  });
});
