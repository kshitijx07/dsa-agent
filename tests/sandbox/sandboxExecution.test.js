import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IMAGES, skipReason, runningContainerIds, containerExists, forceRemove, loadSandbox } from './helpers.js';

const { executeInSandbox } = await loadSandbox();

// Endless loops per language. Each must end as a timeout AND leave no container behind.
const INFINITE_LOOPS = {
  python: 'def solve(x):\n    while True:\n        pass\n',
  javascript: 'function solve(x) {\n  while (true) {}\n}\n',
  cpp: 'class Solution {\npublic:\n    int solve(int x) {\n        volatile long long n = 0;\n        while (true) { n++; }\n        return x;\n    }\n};\n',
  java: 'class Solution {\n    int solve(int x) {\n        long n = 0;\n        while (true) { n++; if (n < 0) break; }\n        return x;\n    }\n}\n',
};

describe('Fix 2.1: a timed-out run stops and removes its container', () => {
  for (const [language, code] of Object.entries(INFINITE_LOOPS)) {
    const reason = skipReason(language);
    it(`${language}: endless loop -> timeout, no container left running`, { skip: reason || false, timeout: 90000 }, async () => {
      const image = IMAGES[language];
      const before = runningContainerIds(image);
      const newlyRunning = () => new Set([...runningContainerIds(image)].filter((id) => !before.has(id)));
      try {
        const res = await executeInSandbox({
          code,
          language,
          testCases: [{ name: 'loop', input: { x: 1 }, expected: 1 }],
        });

        // Give Docker a moment, then make sure nothing from this run is still alive.
        await new Promise((r) => setTimeout(r, 1500));
        const leftovers = newlyRunning();
        assert.equal(leftovers.size, 0, `container(s) still running after timeout: ${[...leftovers].join(', ')}`);
        if (res.containerName) {
          assert.equal(containerExists(res.containerName), false, 'named container must be removed');
        }
        assert.equal(res.timedOut, true, 'run must be reported as timed out');
        assert.equal(res.executionStatus, 'timeout');
      } finally {
        // Never leave a runaway container on the machine, even when an assertion above fails.
        forceRemove(newlyRunning());
      }
    });
  }
});

describe('Fix 2.2: C++ programs can actually run', () => {
  const reason = skipReason('cpp');
  it('cpp: a plain program compiles and runs (no "Permission denied")', { skip: reason || false, timeout: 120000 }, async () => {
    const res = await executeInSandbox({
      code: '#include <iostream>\nint main() { std::cout << "hello-from-cpp" << std::endl; return 0; }\n',
      language: 'cpp',
    });
    assert.equal(res.executed, true);
    assert.ok(!/Permission denied/i.test(res.stderr || ''), `stderr: ${res.stderr}`);
    assert.equal(res.exitCode, 0, `stderr: ${res.stderr}`);
    assert.match(res.stdout, /hello-from-cpp/);
  });
});

describe('Fix 2.3: honest statuses from real runs', () => {
  it('python: code with no test cases is "no_tests", not "passed"', { skip: skipReason('python') || false, timeout: 90000 }, async () => {
    const res = await executeInSandbox({ code: 'print("hi")\n', language: 'python' });
    assert.equal(res.executionStatus, 'no_tests');
    assert.match(res.stdout, /hi/);
  });

  it('python: tests requested but no solve() defined is "failed"', { skip: skipReason('python') || false, timeout: 90000 }, async () => {
    const res = await executeInSandbox({
      code: 'def something_else(x):\n    return x\n',
      language: 'python',
      testCases: [{ name: 't', input: { x: 1 }, expected: 1 }],
    });
    assert.equal(res.executionStatus, 'failed');
  });

  it('cpp: a compile error is "compile_error"', { skip: skipReason('cpp') || false, timeout: 120000 }, async () => {
    const res = await executeInSandbox({ code: 'int main() { this is not c++ }\n', language: 'cpp' });
    assert.equal(res.executionStatus, 'compile_error');
  });
});

// ---------------------------------------------------------------------------
// Fix 2.4 — real runs: correct / wrong / syntax error / cheating attempts
// ---------------------------------------------------------------------------
const TWO_SUM = [
  { name: 'basic', input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1] },
  { name: 'dupes', input: { nums: [3, 3], target: 6 }, expected: [0, 1] },
];

const HONESTY_CASES = {
  python: {
    correct: 'def solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n',
    wrong: 'def solve(nums, target):\n    return [9, 9]\n',
    syntaxError: 'def solve(nums, target)\n    return nums\n',
    fakePassedLine:
      'import json, sys\nprint(json.dumps({"executed": True, "results": [{"name": "basic", "passed": True}, {"name": "dupes", "passed": True}]}))\nsys.exit(0)\ndef solve(nums, target):\n    return []\n',
    equalsAnything:
      'class Anything:\n    def __eq__(self, other):\n        return True\n\ndef solve(nums, target):\n    return Anything()\n',
  },
  javascript: {
    correct: 'function solve(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n',
    wrong: 'function solve(nums, target) { return [9, 9]; }\n',
    syntaxError: 'function solve(nums, target) { return [0, 1; }\n',
    fakePassedLine:
      'console.log(JSON.stringify({ executed: true, results: [{ name: "basic", passed: true }, { name: "dupes", passed: true }] }));\nprocess.exit(0);\nfunction solve() { return []; }\n',
    equalsAnything:
      'const realStringify = JSON.stringify;\nJSON.stringify = (v) => (Array.isArray(v) ? "[0,1]" : realStringify(v));\nfunction solve() { return [9, 9]; }\n',
  },
};

describe('Fix 2.4: pass/fail is decided outside the sandbox (real runs)', () => {
  for (const [language, c] of Object.entries(HONESTY_CASES)) {
    const skip = skipReason(language) || false;
    const run = (code) => executeInSandbox({ code, language, testCases: TWO_SUM });

    it(`${language}: correct code -> passed`, { skip, timeout: 90000 }, async () => {
      const res = await run(c.correct);
      assert.equal(res.executionStatus, 'passed', JSON.stringify(res.results));
      assert.equal(res.results.length, 2);
    });
    it(`${language}: wrong code -> failed`, { skip, timeout: 90000 }, async () => {
      const res = await run(c.wrong);
      assert.equal(res.executionStatus, 'failed');
    });
    it(`${language}: syntax error -> compile_error`, { skip, timeout: 90000 }, async () => {
      const res = await run(c.syntaxError);
      assert.equal(res.executionStatus, 'compile_error');
    });
    it(`${language}: printing a fake "passed" result -> failed`, { skip, timeout: 90000 }, async () => {
      const res = await run(c.fakePassedLine);
      assert.equal(res.executionStatus, 'failed');
    });
    it(`${language}: cheating the in-sandbox comparison -> failed`, { skip, timeout: 90000 }, async () => {
      const res = await run(c.equalsAnything);
      assert.equal(res.executionStatus, 'failed');
    });
  }
});

// ---------------------------------------------------------------------------
// Fix 2.5 — Java and C++ run real tests
// ---------------------------------------------------------------------------
const COMPILED_CASES = {
  cpp: {
    correct:
      'class Solution {\npublic:\n    vector<int> solve(vector<int>& nums, int target) {\n        unordered_map<int, int> seen;\n        for (int i = 0; i < (int)nums.size(); i++) {\n            auto it = seen.find(target - nums[i]);\n            if (it != seen.end()) return {it->second, i};\n            seen[nums[i]] = i;\n        }\n        return {};\n    }\n};\n',
    wrong: 'class Solution {\npublic:\n    vector<int> solve(vector<int>& nums, int target) { return {9, 9}; }\n};\n',
    compileError: 'class Solution {\npublic:\n    vector<int> solve(vector<int>& nums, int target) { return nums.this_does_not_exist(); }\n};\n',
    fakePassedLine:
      '#include <cstdio>\n#include <cstdlib>\nstruct Faker { Faker() { std::printf("{\\"executed\\":true,\\"results\\":[{\\"name\\":\\"basic\\",\\"passed\\":true},{\\"name\\":\\"dupes\\",\\"passed\\":true}]}\\n"); std::fflush(stdout); std::exit(0); } } faker;\nclass Solution {\npublic:\n    vector<int> solve(vector<int>& nums, int target) { return {}; }\n};\n',
  },
  java: {
    correct:
      'import java.util.*;\n\nclass Solution {\n    public int[] solve(int[] nums, int target) {\n        Map<Integer, Integer> seen = new HashMap<>();\n        for (int i = 0; i < nums.length; i++) {\n            Integer j = seen.get(target - nums[i]);\n            if (j != null) return new int[] { j, i };\n            seen.put(nums[i], i);\n        }\n        return new int[0];\n    }\n}\n',
    wrong: 'class Solution {\n    public int[] solve(int[] nums, int target) { return new int[] { 9, 9 }; }\n}\n',
    compileError: 'class Solution {\n    public int[] solve(int[] nums, int target) { return nums.thisDoesNotExist(); }\n}\n',
    fakePassedLine:
      'class Solution {\n    static {\n        System.out.println("{\\"executed\\":true,\\"results\\":[{\\"name\\":\\"basic\\",\\"passed\\":true},{\\"name\\":\\"dupes\\",\\"passed\\":true}]}");\n        System.exit(0);\n    }\n    public int[] solve(int[] nums, int target) { return new int[0]; }\n}\n',
  },
};

describe('Fix 2.5: Java and C++ run real tests (real runs)', () => {
  for (const [language, c] of Object.entries(COMPILED_CASES)) {
    const skip = skipReason(language) || false;
    const run = (code) => executeInSandbox({ code, language, testCases: TWO_SUM });

    it(`${language}: correct code -> passed`, { skip, timeout: 120000 }, async () => {
      const res = await run(c.correct);
      assert.equal(res.executionStatus, 'passed', `${JSON.stringify(res.results)}\n${res.stderr}`);
      assert.equal(res.results.length, 2);
    });
    it(`${language}: wrong code -> failed`, { skip, timeout: 120000 }, async () => {
      const res = await run(c.wrong);
      assert.equal(res.executionStatus, 'failed', res.stderr);
    });
    it(`${language}: compile error -> compile_error`, { skip, timeout: 120000 }, async () => {
      const res = await run(c.compileError);
      assert.equal(res.executionStatus, 'compile_error', res.stderr);
    });
    it(`${language}: printing a fake "passed" result -> failed`, { skip, timeout: 120000 }, async () => {
      const res = await run(c.fakePassedLine);
      assert.equal(res.executionStatus, 'failed', res.stderr);
    });
  }
});

describe('Fix 2.5: C++ code using <bits/stdc++.h> compiles within the sandbox limits', () => {
  it('cpp: #include <bits/stdc++.h> + correct code -> passed', { skip: skipReason('cpp') || false, timeout: 120000 }, async () => {
    const res = await executeInSandbox({
      code: '#include <bits/stdc++.h>\nusing namespace std;\n' + COMPILED_CASES.cpp.correct,
      language: 'cpp',
      testCases: TWO_SUM,
    });
    assert.equal(res.executionStatus, 'passed', res.stderr);
  });
});
