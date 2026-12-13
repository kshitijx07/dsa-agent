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

describe('M4: re-running a deploy of the same commit does not fail on the ECR push', () => {
  it('build, scan and push are skipped when the image tag already exists', async () => {
    const { readFileSync } = await import('node:fs');
    const wf = readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.match(wf, /id: check-image[\s\S]*aws ecr describe-images --repository-name dsa-swarm-app --image-ids imageTag="\$IMAGE_TAG"/);
    for (const step of ['Build Immutable Container Image', 'Run Blocking Trivy Vulnerability Scan', 'Push Immutable Image Tag to Amazon ECR']) {
      assert.match(wf, new RegExp(`- name: ${step}\\n\\s+if: steps\\.check-image\\.outputs\\.exists != 'true'`), step);
    }
    assert.ok(wf.indexOf('id: check-image') < wf.indexOf('- name: Build Immutable Container Image'));
    // Without this permission the check would silently say "not there" and the push would fail again.
    const iam = readFileSync(new URL('../../terraform/modules/iam_oidc/main.tf', import.meta.url), 'utf8');
    assert.match(iam, /"ecr:DescribeImages"/);
  });
});
