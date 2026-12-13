import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IMAGES, skipReason, runningContainerIds, containerExists, forceRemove, loadSandbox } from './helpers.js';

const { executeInSandbox } = await loadSandbox();

// Endless loops per language. Each must end as a timeout AND leave no container behind.
const INFINITE_LOOPS = {
  python: 'def solve(x):\n    while True:\n        pass\n',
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
