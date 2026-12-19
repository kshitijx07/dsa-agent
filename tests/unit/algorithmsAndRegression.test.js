import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { closePool } from '../../db/pool.js';
import { cacheService } from '../../services/cacheService.js';

import { DETERMINISTIC_TEST_SUITES, generateConstraintEdgeCases } from '../../execution/testSuites.js';
import { chunkStructuredDocument } from '../../ingestion/chunkers/structureChunker.js';
import { applyOutputGuardrail } from '../../prompts/guardrails.js';
import { computeTriadCaseMetrics } from '../../eval/runEval.js';
import { loadConfig } from '../../config/index.js';
import { redactPII } from '../../core/utils/piiRedactor.js';
import { assertSafePublicHttpUrl, PlatformService } from '../../services/platformService.js';
import { AuthorizedUrlConnector } from '../../ingestion/connectors/urlConnector.js';
import { SqsJobQueueAdapter } from '../../ingestion/queue/jobQueue.js';
import { PgCheckpointer } from '../../core/pgCheckpointer.js';

// Seeded PRNG (Mulberry32) for reproducible property-based differential tests
function createRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Reference canonical algorithm implementations verified against independent oracles
const CANONICAL_ALGOS = {
  twoSum(nums, target) {
    const seen = new Map();
    for (let i = 0; i < nums.length; i += 1) {
      const need = target - nums[i];
      if (seen.has(need)) return [seen.get(need), i];
      seen.set(nums[i], i);
    }
    return [];
  },
  binarySearch(nums, target) {
    let l = 0;
    let r = nums.length - 1;
    while (l <= r) {
      const m = l + ((r - l) >> 1);
      if (nums[m] === target) return m;
      if (nums[m] < target) l = m + 1;
      else r = m - 1;
    }
    return -1;
  },
  validParentheses(s) {
    const map = { ')': '(', ']': '[', '}': '{' };
    const st = [];
    for (const ch of s) {
      if (ch === '(' || ch === '[' || ch === '{') st.push(ch);
      else if (st.pop() !== map[ch]) return false;
    }
    return st.length === 0;
  },
  maxSubarrayKadane(nums) {
    if (!nums.length) return 0;
    let cur = nums[0];
    let best = nums[0];
    for (let i = 1; i < nums.length; i += 1) {
      cur = Math.max(nums[i], cur + nums[i]);
      best = Math.max(best, cur);
    }
    return best;
  },
  knapsack01(weights, values, W) {
    const dp = new Array(W + 1).fill(0);
    for (let i = 0; i < weights.length; i += 1) {
      for (let w = W; w >= weights[i]; w -= 1) {
        dp[w] = Math.max(dp[w], dp[w - weights[i]] + values[i]);
      }
    }
    return dp[W];
  },
  mergeIntervals(intervals) {
    if (!intervals.length) return [];
    const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [[...sorted[0]]];
    for (let i = 1; i < sorted.length; i += 1) {
      const last = out[out.length - 1];
      if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);
      else out.push([...sorted[i]]);
    }
    return out;
  },
  lisFast(nums) {
    const tails = [];
    for (const x of nums) {
      let l = 0;
      let r = tails.length;
      while (l < r) {
        const m = (l + r) >> 1;
        if (tails[m] < x) l = m + 1;
        else r = m;
      }
      tails[l] = x;
    }
    return tails.length;
  },
  courseScheduleKahn(n, prerequisites) {
    const adj = Array.from({ length: n }, () => []);
    const indeg = new Array(n).fill(0);
    for (const [a, b] of prerequisites) {
      adj[b].push(a);
      indeg[a] += 1;
    }
    const q = [];
    for (let i = 0; i < n; i += 1) if (indeg[i] === 0) q.push(i);
    let visited = 0;
    while (q.length) {
      const u = q.shift();
      visited += 1;
      for (const v of adj[u]) {
        indeg[v] -= 1;
        if (indeg[v] === 0) q.push(v);
      }
    }
    return visited === n;
  },
  trapRainWater(h) {
    let l = 0;
    let r = h.length - 1;
    let lMax = 0;
    let rMax = 0;
    let water = 0;
    while (l < r) {
      if (h[l] <= h[r]) {
        lMax = Math.max(lMax, h[l]);
        water += lMax - h[l];
        l += 1;
      } else {
        rMax = Math.max(rMax, h[r]);
        water += rMax - h[r];
        r -= 1;
      }
    }
    return water;
  },
};

describe('Phase 4: Canonical DSA Suites, Edge Cases & Differential Oracles', () => {
  it('verifies all repository DETERMINISTIC_TEST_SUITES cases and constraint edge-case generators', () => {
    for (const tc of DETERMINISTIC_TEST_SUITES['two-sum']) {
      assert.deepEqual(CANONICAL_ALGOS.twoSum(tc.input.nums, tc.input.target), tc.expected);
    }
    for (const tc of DETERMINISTIC_TEST_SUITES['binary-search']) {
      assert.equal(CANONICAL_ALGOS.binarySearch(tc.input.nums, tc.input.target), tc.expected);
    }
    for (const tc of DETERMINISTIC_TEST_SUITES['valid-parentheses']) {
      assert.equal(CANONICAL_ALGOS.validParentheses(tc.input.s), tc.expected);
    }
    for (const tc of DETERMINISTIC_TEST_SUITES['knapsack-01']) {
      assert.equal(CANONICAL_ALGOS.knapsack01(tc.input.weights, tc.input.values, tc.input.W), tc.expected);
    }
    for (const tc of DETERMINISTIC_TEST_SUITES['merge-intervals']) {
      assert.deepEqual(CANONICAL_ALGOS.mergeIntervals(tc.input.intervals), tc.expected);
    }

    const edgeNotes = generateConstraintEdgeCases(['1 <= nums.length <= 10^5', '-10^9 <= nums[i] <= 10^9', 'sorted ascending duplicates']);
    assert.ok(edgeNotes.some((n) => n.includes('10^5')));
    assert.ok(edgeNotes.some((n) => n.includes('32-bit')));
    assert.ok(edgeNotes.some((n) => n.includes('duplicate')));
  });

  it('differential property test: Kadane O(N) vs brute-force O(N^2) oracle across 100 seeded arrays', () => {
    const rng = createRng(42);
    const bruteMaxSubarray = (arr) => {
      if (!arr.length) return 0;
      let best = -Infinity;
      for (let i = 0; i < arr.length; i += 1) {
        let sum = 0;
        for (let j = i; j < arr.length; j += 1) {
          sum += arr[j];
          best = Math.max(best, sum);
        }
      }
      return best;
    };

    assert.equal(CANONICAL_ALGOS.maxSubarrayKadane([]), 0);
    assert.equal(CANONICAL_ALGOS.maxSubarrayKadane([-7]), -7);
    assert.equal(CANONICAL_ALGOS.maxSubarrayKadane([-5, -2, -9]), -2);

    for (let t = 0; t < 100; t += 1) {
      const len = 1 + Math.floor(rng() * 30);
      const arr = Array.from({ length: len }, () => Math.floor(rng() * 41) - 20);
      assert.equal(CANONICAL_ALGOS.maxSubarrayKadane(arr), bruteMaxSubarray(arr), `Mismatch on seed trial ${t}`);
    }
  });

  it('differential property test: Binary Search O(log N) vs linear oracle & LIS O(N log N) vs O(N^2) DP', () => {
    const rng = createRng(99);
    const dpLisQuadratic = (nums) => {
      if (!nums.length) return 0;
      const dp = new Array(nums.length).fill(1);
      for (let i = 0; i < nums.length; i += 1) {
        for (let j = 0; j < i; j += 1) {
          if (nums[j] < nums[i]) dp[i] = Math.max(dp[i], dp[j] + 1);
        }
      }
      return Math.max(...dp);
    };

    for (let t = 0; t < 60; t += 1) {
      const set = new Set();
      const len = Math.floor(rng() * 25);
      while (set.size < len) set.add(Math.floor(rng() * 80) - 40);
      const sorted = Array.from(set).sort((a, b) => a - b);
      const target = Math.floor(rng() * 80) - 40;
      assert.equal(CANONICAL_ALGOS.binarySearch(sorted, target), sorted.indexOf(target));

      const seq = Array.from({ length: len }, () => Math.floor(rng() * 50) - 25);
      assert.equal(CANONICAL_ALGOS.lisFast(seq), dpLisQuadratic(seq));
    }
  });

  it('differential property test: Trapping Rain Water two-pointer vs prefix-max oracle & DAG Course Schedule edge cases', () => {
    const trapOracle = (h) => {
      let sum = 0;
      for (let i = 0; i < h.length; i += 1) {
        let lm = 0;
        let rm = 0;
        for (let l = 0; l <= i; l += 1) lm = Math.max(lm, h[l]);
        for (let r = i; r < h.length; r += 1) rm = Math.max(rm, h[r]);
        sum += Math.max(0, Math.min(lm, rm) - h[i]);
      }
      return sum;
    };
    const rng = createRng(777);
    assert.equal(CANONICAL_ALGOS.trapRainWater([]), 0);
    assert.equal(CANONICAL_ALGOS.trapRainWater([5]), 0);
    for (let t = 0; t < 50; t += 1) {
      const h = Array.from({ length: Math.floor(rng() * 20) }, () => Math.floor(rng() * 12));
      assert.equal(CANONICAL_ALGOS.trapRainWater(h), trapOracle(h));
    }

    // Graph edge cases: self-loop, disconnected acyclic, 2-cycle, duplicate edges
    assert.equal(CANONICAL_ALGOS.courseScheduleKahn(3, [[0, 0]]), false);
    assert.equal(CANONICAL_ALGOS.courseScheduleKahn(4, [[1, 0], [3, 2]]), true);
    assert.equal(CANONICAL_ALGOS.courseScheduleKahn(3, [[1, 0], [1, 0], [2, 1]]), true);
    assert.equal(CANONICAL_ALGOS.courseScheduleKahn(3, [[1, 0], [2, 1], [0, 2]]), false);
  });
});

describe('Phase 15: Regression Tests for Audited & Fixed Defects', () => {
  it('REG-01: chunkStructuredDocument safely handles pages: null without throwing TypeError', () => {
    const res = chunkStructuredDocument({
      documentKey: 'null-pages-doc',
      pages: null,
      rawText: '# Binary Search\nBinary search halves the sorted interval on each step.',
      docType: 'note',
    });
    assert.ok(res.parentSections.length >= 1);
    assert.ok(res.childChunks.length >= 1);
  });

  it('REG-02: applyOutputGuardrail respects passed Docker execution and eval detects ungrounded claims', () => {
    const executedOut = applyOutputGuardrail({
      answer: 'All test cases passed at runtime [doc:1].',
      retrievedChunks: [{ citationId: 'doc:1' }],
      validationResult: { executionStatus: 'passed', executionSummary: { executed: true } },
    });
    assert.ok(!executedOut.answer.includes('Analysis is static only'));
    assert.ok(!executedOut.guardrailFlags.includes('execution_honesty_notice_added'));

    const ungroundedEval = computeTriadCaseMetrics({
      evalCase: { id: 'ev-1', expectedKeywords: ['binary', 'search'] },
      retrievedHits: [{ id: '1', citationId: 'doc:1', content: 'binary search algorithm' }],
      answer: 'All test cases passed at runtime [doc:1].',
      validationResult: { executionStatus: 'not_run' },
    });
    assert.ok(ungroundedEval.groundedFaithfulness < 1.0);
  });

  it('REG-03: loadConfig rejects missing or weak default JWT_SECRET in NODE_ENV=production', () => {
    assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /SECURITY_CONFIG_ERROR/);
    assert.throws(
      () => loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'dev-insecure-change-me-32-chars-minimum!' }),
      /SECURITY_CONFIG_ERROR/
    );
    const prodCfg = loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'xK9#veryStrongProdSecretValueForJWT123456' });
    assert.equal(prodCfg.nodeEnv, 'production');
  });

  it('REG-04: SSRF filters block RFC1918 172.16-31.x, IPv6 link-local, and unchecked external_url imports', async () => {
    assert.throws(() => assertSafePublicHttpUrl('http://172.17.0.1:8080/internal'), /Blocked non-public/);
    assert.throws(() => assertSafePublicHttpUrl('http://[fe80::1]/meta'), /Blocked non-public/);
    const conn172 = new AuthorizedUrlConnector({ uri: 'http://172.18.0.5:3001/health' });
    await assert.rejects(() => conn172.fetchDocuments(), /Blocked non-public/);

    const platSvc = new PlatformService();
    await assert.rejects(
      () => platSvc.importProblemToCatalog({ title: 'Bad Ext', platform: 'external_url', sourceUrl: 'http://169.254.169.254/latest/meta-data/' }),
      /Blocked non-public/
    );
  });

  it('REG-05: piiRedactor preserves large 10^13-10^15 DSA numeric constraints while scrubbing formatted cards', () => {
    const dsaSpec = 'Constraints: 1 <= N <= 1000000000000000 and mod = 99824435312345.';
    assert.equal(redactPII(dsaSpec), dsaSpec);

    const groupedCard = 'Pay using card 4111-1111-1111-1111 immediately.';
    assert.equal(redactPII(groupedCard), 'Pay using card [REDACTED_CARD] immediately.');
  });

  it('REG-06: SqsJobQueueAdapter sends FIFO fields only for .fifo queue URLs', async () => {
    const sentCommands = [];
    const stdQueue = new SqsJobQueueAdapter('https://sqs.us-east-1.amazonaws.com/123456789012/dsa-sync-queue');
    // Stub parent DB enqueue & SQS client send
    stdQueue.sqs = { send: async (cmd) => sentCommands.push(cmd.input) };
    // Call internal send via prototype override on super.enqueue not trivial; instead test enqueue with pg stub
    stdQueue.__proto__.__proto__.enqueue = async () => ({ id: 'job-123' });
    await stdQueue.enqueue({ sourceId: 'src-1', jobType: 'incremental' });
    assert.equal(sentCommands[0].MessageGroupId, undefined);

    const fifoQueue = new SqsJobQueueAdapter('https://sqs.us-east-1.amazonaws.com/123456789012/dsa-sync-queue.fifo');
    fifoQueue.sqs = { send: async (cmd) => sentCommands.push(cmd.input) };
    await fifoQueue.enqueue({ sourceId: 'src-1', jobType: 'incremental' });
    assert.equal(sentCommands[1].MessageGroupId, 'src-1');
    assert.equal(sentCommands[1].MessageDeduplicationId, 'job-123');
  });

  it('REG-07: PgCheckpointer offline fallback isolates checkpoints across users', async () => {
    const cp = new PgCheckpointer();
    const thread = `offline-iso-${Date.now()}`;
    await cp.saveCheckpoint({ threadId: thread, userId: 'user-alice', statePayload: { summary: 'Alice private secret' } });
    const bobRead = await cp.loadLatestCheckpoint(thread, '', 'user-bob');
    const aliceRead = await cp.loadLatestCheckpoint(thread, '', 'user-alice');
    assert.equal(bobRead, null);
    assert.equal(aliceRead?.state_payload?.summary, 'Alice private secret');
  });

  after(async () => {
    await cacheService.close();
    await closePool();
  });
});
