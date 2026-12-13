// H3: code the AI writes goes through the same restricted-API check as user code before it is run.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.GEMINI_API_KEY ||= 'test-dummy-key-not-real';
const { createMultiAgentSwarm } = await import('../../core/multiAgentGraph.js');

async function runWithAiCode(implementation) {
  const sandboxCalls = [];
  const swarm = createMultiAgentSwarm({
    llmHarness: {
      async generate() { return { text: 'mock', tokens: 1, model: 'mock' }; },
      async generateStructured({ schema, fallbackValue }) {
        return { data: schema.parse({ ...(fallbackValue || {}), implementation }), tokens: 1, model: 'mock' };
      },
      async generateStream({ onToken }) { onToken('ok'); return { text: 'ok', tokens: 1, model: 'mock' }; },
    },
    vectorStore: { async hybridSearch() { return []; }, async getStats() { return {}; } },
    embeddingProvider: { async embedQuery() { return new Array(768).fill(0.01); } },
    checkpointer: {
      async ensureConversation() {}, async loadLatestCheckpoint() { return null; },
      async saveCheckpoint() { return 'ckpt'; }, async recordTurn() {},
    },
    sandboxRunner: async (args) => { sandboxCalls.push(args); return { executionStatus: 'passed' }; },
  });
  const result = await swarm.invoke({
    userQuery: 'Solve two sum in python', language: 'python', executeCode: true,
    threadId: 't-h3', userId: 'u-h3', traceId: 'tr-h3',
  });
  return { sandboxCalls, result };
}

describe('H3: AI-written code is checked before the sandbox runs it', () => {
  it('clean AI code still runs (the test reaches the sandbox)', async () => {
    const { sandboxCalls } = await runWithAiCode('def solve(nums, target):\n    return [0, 1]');
    assert.equal(sandboxCalls.length, 1);
  });

  it('AI code that reads secrets or opens processes is blocked', async () => {
    const { sandboxCalls, result } = await runWithAiCode('import os, subprocess\ndef solve(n, t):\n    subprocess.run(["sh"]); return os.environ');
    assert.equal(sandboxCalls.length, 0, 'sandbox must not run restricted AI code');
    assert.equal(result.validationResult?.executionStatus, 'blocked_by_guardrail');
  });
});

describe('M10: the graph step limit from config is really applied', () => {
  it('every run of the compiled graph carries LANGGRAPH_RECURSION_LIMIT', async () => {
    const { config } = await import('../../config/index.js');
    const swarm = createMultiAgentSwarm({ llmHarness: {}, vectorStore: {}, embeddingProvider: {}, checkpointer: {} });
    assert.equal(swarm.config?.recursionLimit, config.recursionLimit);
  });
});
