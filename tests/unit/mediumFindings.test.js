// Phase 6.7 Medium findings. Each test failed before its fix.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LLMHarness } from '../../prompts/llmHarness.js';

const never = () => new Promise(() => {});

describe('M2: a model call that stops answering is timed out', () => {
  it('a stream that sends one chunk and then goes silent fails within the timeout', async () => {
    let closed = false;
    const fakeClient = () => ({
      models: {
        async generateContentStream() {
          return {
            [Symbol.asyncIterator]() {
              let sent = false;
              return {
                next() {
                  if (!sent) { sent = true; return Promise.resolve({ value: { text: 'Bin' }, done: false }); }
                  return never();
                },
                return() { closed = true; return Promise.resolve({ done: true }); },
              };
            },
          };
        },
      },
    });
    const llm = new LLMHarness({ apiKeys: ['k'], timeoutMs: 150, maxRetries: 1, clientFactory: fakeClient });
    const tokens = [];
    const started = Date.now();
    await assert.rejects(llm.generateStream({ contents: [], onToken: (t) => tokens.push(t) }), /timed out/);
    assert.ok(Date.now() - started < 1500, 'gave up near the timeout');
    assert.deepEqual(tokens, ['Bin']);
    assert.equal(closed, true, 'the stalled stream was closed');
  });

  it('a non-streaming call that never answers fails within the timeout', async () => {
    const fakeClient = () => ({ models: { generateContent: never } });
    const llm = new LLMHarness({ apiKeys: ['k'], timeoutMs: 100, maxRetries: 1, clientFactory: fakeClient });
    await assert.rejects(llm.generate({ contents: [] }), /timed out/);
  });
});
