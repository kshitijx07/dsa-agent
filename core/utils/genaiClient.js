import { GoogleGenAI } from '@google/genai';
import config from '../../config/index.js';

/**
 * One place that decides how the app reaches Gemini:
 *  - Vertex AI (GOOGLE_GENAI_USE_VERTEXAI=true): the runtime's own Google identity (Cloud Run service
 *    account / Application Default Credentials). No API key.
 *  - Gemini API: the key(s) in GEMINI_API_KEY, rotated by KeyRotator.
 */

// Stand-in "key" so KeyRotator keeps working unchanged in Vertex mode (one credential, never rotated).
export const VERTEX_CREDENTIAL = 'vertex-adc';

export function credentialKeys(cfg = config) {
  return cfg.useVertexAi ? [VERTEX_CREDENTIAL] : cfg.geminiApiKeys;
}

const vertexClients = new Map();

export function createGenAiClient(apiKey, cfg = config, { purpose = 'generate' } = {}) {
  if (cfg.useVertexAi) {
    const location =
      purpose === 'embed' ? cfg.vertexEmbeddingLocation || cfg.vertexLocation : cfg.vertexLocation;
    const cacheKey = `${cfg.vertexProject}|${location}`;
    if (!vertexClients.has(cacheKey)) {
      vertexClients.set(cacheKey, new GoogleGenAI({ vertexai: true, project: cfg.vertexProject, location }));
    }
    return vertexClients.get(cacheKey);
  }
  // v1beta: preview models (e.g. gemini-3-flash-preview, the fallback) are not served on the SDK's default v1.
  return new GoogleGenAI({ apiKey, apiVersion: cfg.geminiApiVersion });
}

/**
 * Gemini 3 models think before answering, and thinking tokens count against maxOutputTokens. With the
 * app's small output limits the default (high) level can leave no room for the answer, so it is set low.
 * Older models (2.x) get no thinking config.
 */
export function thinkingConfigFor(model, cfg = config) {
  if (!/^gemini-3/.test(String(model || '')) || !cfg.llmThinkingLevel) return undefined;
  return { thinkingLevel: cfg.llmThinkingLevel };
}
