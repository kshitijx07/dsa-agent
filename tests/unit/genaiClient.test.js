import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../../config/index.js';
import { LLMHarness } from '../../prompts/llmHarness.js';
import { credentialKeys, createGenAiClient, thinkingConfigFor, VERTEX_CREDENTIAL } from '../../core/utils/genaiClient.js';

const base = { NODE_TEST_CONTEXT: '1' };

describe('Vertex AI / Gemini API client selection', () => {
  it('uses the Gemini API keys when Vertex AI is off', () => {
    const cfg = loadConfig({ ...base, GEMINI_API_KEY: 'k1,k2' });
    assert.equal(cfg.useVertexAi, false);
    assert.equal(cfg.llmAvailable, true);
    assert.deepEqual(credentialKeys(cfg), ['k1', 'k2']);
  });

  it('marks the LLM unavailable with neither a key nor Vertex AI', () => {
    const cfg = loadConfig({ ...base });
    assert.equal(cfg.llmAvailable, false);
    assert.deepEqual(credentialKeys(cfg), []);
  });

  it('uses one Vertex credential and no key when GOOGLE_GENAI_USE_VERTEXAI=true', () => {
    const cfg = loadConfig({ ...base, GOOGLE_GENAI_USE_VERTEXAI: 'true', GOOGLE_CLOUD_PROJECT: 'p1' });
    assert.equal(cfg.useVertexAi, true);
    assert.equal(cfg.llmAvailable, true);
    assert.equal(cfg.vertexLocation, 'global');
    assert.deepEqual(credentialKeys(cfg), [VERTEX_CREDENTIAL]);
    const client = createGenAiClient(VERTEX_CREDENTIAL, cfg);
    assert.equal(client.vertexai, true);
    assert.equal(createGenAiClient(VERTEX_CREDENTIAL, cfg), client, 'one cached client per project/location');
  });

  it('can send embeddings to a different Vertex location', () => {
    const cfg = loadConfig({
      ...base,
      GOOGLE_GENAI_USE_VERTEXAI: 'true',
      GOOGLE_CLOUD_PROJECT: 'p1',
      VERTEX_EMBEDDING_LOCATION: 'us-central1',
    });
    const gen = createGenAiClient(VERTEX_CREDENTIAL, cfg);
    const embed = createGenAiClient(VERTEX_CREDENTIAL, cfg, { purpose: 'embed' });
    assert.notEqual(gen, embed);
    assert.equal(embed, createGenAiClient(VERTEX_CREDENTIAL, cfg, { purpose: 'embed' }));
  });

  it('refuses Vertex AI without a project', () => {
    assert.throws(() => loadConfig({ ...base, GOOGLE_GENAI_USE_VERTEXAI: 'true' }), /GOOGLE_CLOUD_PROJECT/);
  });

  it('sets a thinking level only for Gemini 3 models', () => {
    const cfg = loadConfig({ ...base });
    assert.deepEqual(thinkingConfigFor('gemini-3-flash-preview', cfg), { thinkingLevel: 'LOW' });
    assert.equal(thinkingConfigFor('gemini-2.5-flash', cfg), undefined);
    assert.equal(thinkingConfigFor('gemini-3-flash-preview', loadConfig({ ...base, LLM_THINKING_LEVEL: '' })), undefined);
  });

  it('does not retry a permission denial', async () => {
    let calls = 0;
    const harness = new LLMHarness({
      apiKeys: ['k'],
      maxRetries: 3,
      clientFactory: () => ({
        models: {
          generateContent: async () => {
            calls += 1;
            throw Object.assign(new Error('{"error":{"code":403,"status":"PERMISSION_DENIED"}}'), { status: 403 });
          },
        },
      }),
    });
    await assert.rejects(() => harness.generate({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }] }), /PERMISSION_DENIED/);
    assert.equal(calls, 1);
  });
});
