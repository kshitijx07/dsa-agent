import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { KeyRotator, classifyKeyFailure } from '../../ingestion/embeddings/embeddingProvider.js';
import { LLMHarness } from '../../prompts/llmHarness.js';

const ok = (text) => ({ text, usageMetadata: { totalTokenCount: 5 } });
const fail = (status, message) => Object.assign(new Error(message), { status });
const ask = (h) => h.generate({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }] });

/** Harness over fake keys; `behaviour[key]` is a function called for each request on that key. */
function harnessWith(behaviour, maxRetries = 4) {
  const used = [];
  const harness = new LLMHarness({
    apiKeys: Object.keys(behaviour),
    maxRetries,
    primaryModel: 'm',
    fallbackModel: 'm',
    clientFactory: (key) => ({
      models: {
        generateContent: async () => {
          used.push(key);
          return behaviour[key]();
        },
      },
    }),
  });
  return { harness, used };
}

describe('Gemini key rotation by each key\'s limits', () => {
  it('classifies failures and how long a key is benched', () => {
    assert.equal(classifyKeyFailure(fail(429, 'Quota exceeded. Please retry in 37.2s.')).kind, 'rate');
    assert.equal(classifyKeyFailure(fail(429, 'Please retry in 37.2s.')).cooldownMs, 39000);
    const daily = classifyKeyFailure(fail(429, 'Quota exceeded for metric GenerateRequestsPerDayPerProjectPerModel'));
    assert.deepEqual([daily.kind, daily.cooldownMs], ['daily', 3600000]);
    assert.equal(classifyKeyFailure(fail(400, 'API key not valid. Please pass a valid API key.')).kind, 'auth');
    assert.equal(classifyKeyFailure(fail(403, 'PERMISSION_DENIED')).kind, 'auth');
    assert.equal(classifyKeyFailure(fail(503, 'The model is overloaded')).kind, 'other');
  });

  it('spreads calls over the keys one after the other', async () => {
    const { harness, used } = harnessWith({ a: () => ok('A'), b: () => ok('B'), c: () => ok('C') });
    for (let i = 0; i < 4; i += 1) await ask(harness);
    assert.deepEqual(used, ['a', 'b', 'c', 'a']);
  });

  it('moves to the next key when one hits its limit, and skips it until it resets', async () => {
    const { harness, used } = harnessWith({
      a: () => { throw fail(429, 'Resource exhausted. Please retry in 30s.'); },
      b: () => ok('B'),
      c: () => ok('C'),
    });
    assert.equal((await ask(harness)).text, 'B');
    await ask(harness);
    await ask(harness);
    assert.deepEqual(used, ['a', 'b', 'c', 'b'], 'key a is not used again while benched');
  });

  it('benches a key whose daily quota is used up for an hour', async () => {
    const { harness } = harnessWith({
      a: () => { throw fail(429, 'Quota exceeded for metric GenerateRequestsPerDayPerProjectPerModel-FreeTier'); },
      b: () => ok('B'),
    });
    await ask(harness);
    const benched = harness.rotator.getStatus().coolingDown.find((c) => c.keyIndex === 0);
    assert.ok(benched.remainingMs > 59 * 60 * 1000);
  });

  it('skips a rejected key and still answers with a good one', async () => {
    const { harness } = harnessWith({
      bad: () => { throw fail(400, 'API key not valid. Please pass a valid API key.'); },
      good: () => ok('fine'),
    });
    assert.equal((await ask(harness)).text, 'fine');
  });

  it('stops at once when every key is out, instead of retrying', async () => {
    const { harness, used } = harnessWith({
      a: () => { throw fail(429, 'GenerateRequestsPerDay quota exceeded'); },
      b: () => { throw fail(429, 'GenerateRequestsPerDay quota exceeded'); },
    });
    await assert.rejects(() => ask(harness), /quota/);
    assert.deepEqual(used, ['a', 'b']);
  });

  it('keeps a key in the rotation on errors that are not about the key', async () => {
    let n = 0;
    const { harness } = harnessWith({ a: () => { n += 1; if (n === 1) throw fail(503, 'overloaded'); return ok('A'); } }, 2);
    assert.equal((await ask(harness)).text, 'A');
    assert.equal(harness.rotator.getStatus().coolingDown.length, 0);
  });

  it('reports whether any key is free', () => {
    const r = new KeyRotator(['a', 'b']);
    r.markRateLimited(0, 60000);
    assert.equal(r.hasAvailableKey(), true);
    r.markRateLimited(1, 60000);
    assert.equal(r.hasAvailableKey(), false);
  });
});
