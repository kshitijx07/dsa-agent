import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as sandbox from '../../execution/sandboxRunner.js';
import { getLanguageAdapter } from '../../execution/languages.js';

const baseArgs = {
  hostDir: '/tmp/test',
  image: 'python:3.12-alpine',
  cmd: ['python3', '/work/solution.py'],
  memoryMb: 128,
  cpuLimit: '0.5',
  pidsLimit: 32,
};

// ---------------------------------------------------------------------------
// Fix 2.1 — every run is named/labelled and has a timeout inside the container
// ---------------------------------------------------------------------------
describe('Fix 2.1: sandbox containers can always be found and stopped', () => {
  it('docker args carry a unique name, the dsa-sandbox label and -i (stdin)', () => {
    const args = sandbox.buildDockerSandboxArgs({ ...baseArgs, containerName: 'dsa-sbx-test-1' });
    const nameAt = args.indexOf('--name');
    assert.ok(nameAt > 0, 'missing --name');
    assert.equal(args[nameAt + 1], 'dsa-sbx-test-1');
    const labelAt = args.indexOf('--label');
    assert.ok(labelAt > 0, 'missing --label');
    assert.equal(args[labelAt + 1], sandbox.SANDBOX_CONTAINER_LABEL);
    assert.ok(args.includes('-i'), 'missing -i: stdin would never reach the program');
    // Existing protections unchanged
    for (const flag of ['--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges']) {
      assert.ok(args.includes(flag), `missing ${flag}`);
    }
    assert.ok(args.includes('65534:65534'));
  });

  it('the run step is wrapped in an in-container `timeout -s KILL` for every language', () => {
    for (const lang of ['python', 'javascript', 'cpp', 'java']) {
      const adapter = getLanguageAdapter(lang);
      const fileName = lang === 'java' ? 'Main.java' : `solution.${adapter.extension}`;
      const cmd = sandbox.buildSandboxCommand(adapter, fileName, 5000).join(' ');
      assert.match(cmd, /timeout -s KILL 5 /, `${lang}: run step not wrapped in timeout: ${cmd}`);
    }
  });

  it('the host deadline gives compiled languages a separate compile budget', () => {
    const py = sandbox.hostDeadlineMs(getLanguageAdapter('python'), 5000);
    const cpp = sandbox.hostDeadlineMs(getLanguageAdapter('cpp'), 5000);
    assert.ok(py > 5000, 'host deadline must leave room for container start-up');
    assert.ok(cpp > py, 'compiled languages need extra time to compile');
  });
});

// ---------------------------------------------------------------------------
// Fix 2.2 — compiled programs get an exec-allowed scratch dir; /tmp stays noexec
// ---------------------------------------------------------------------------
describe('Fix 2.2: C++ binaries run from an exec-allowed dir, other protections unchanged', () => {
  const tmpfsMounts = (args) => args.flatMap((a, i) => (a === '--tmpfs' ? [args[i + 1]] : []));

  it('C++ compiles into and runs from the exec-allowed sandbox dir, never /tmp', () => {
    const cpp = getLanguageAdapter('cpp');
    const cmd = sandbox.buildSandboxCommand(cpp, 'solution.cpp', 5000).join(' ');
    assert.ok(cmd.includes(`-o ${sandbox.EXEC_SCRATCH_DIR}/`), `binary must be written to ${sandbox.EXEC_SCRATCH_DIR}: ${cmd}`);
    assert.ok(!/\/tmp\/a\.out/.test(cmd), `binary must not be in noexec /tmp: ${cmd}`);
  });

  it('only compiled languages get the exec-allowed tmpfs; /tmp stays noexec for everyone', () => {
    for (const lang of ['python', 'javascript', 'cpp', 'java']) {
      const adapter = getLanguageAdapter(lang);
      const mounts = tmpfsMounts(
        sandbox.buildDockerSandboxArgs({ ...baseArgs, execScratch: Boolean(adapter.needsExecScratch) })
      );
      const tmp = mounts.find((m) => m.startsWith('/tmp:'));
      assert.ok(tmp && tmp.includes('noexec'), `${lang}: /tmp must stay noexec`);
      const scratch = mounts.find((m) => m.startsWith(`${sandbox.EXEC_SCRATCH_DIR}:`));
      if (lang === 'cpp') {
        assert.ok(scratch, 'cpp needs the exec scratch dir');
        assert.ok(scratch.includes('nosuid') && /size=\d+m/.test(scratch), 'scratch dir must be nosuid and size-limited');
      } else {
        assert.equal(scratch, undefined, `${lang} must not get an exec-allowed dir`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Fix 2.3 — "passed" only when at least one test ran and every test passed
// ---------------------------------------------------------------------------
describe('Fix 2.3: honest execution statuses', () => {
  const ok = (n) => Array.from({ length: n }, (_, i) => ({ name: `c${i}`, passed: true }));

  it('a program with no test cases that exits normally is "no_tests", never "passed"', () => {
    assert.equal(sandbox.decideStatus({ mode: 'program', exitCode: 0, results: [] }), 'no_tests');
  });
  it('a program with no test cases that crashes is "failed"', () => {
    assert.equal(sandbox.decideStatus({ mode: 'program', exitCode: 1, results: [] }), 'failed');
  });
  it('tests were requested but none produced a result -> "failed"', () => {
    assert.equal(sandbox.decideStatus({ mode: 'tests', exitCode: 0, results: [] }), 'failed');
  });
  it('all tests passed -> "passed"; any failure -> "failed"', () => {
    assert.equal(sandbox.decideStatus({ mode: 'tests', exitCode: 0, results: ok(3) }), 'passed');
    assert.equal(
      sandbox.decideStatus({ mode: 'tests', exitCode: 0, results: [...ok(2), { name: 'x', passed: false }] }),
      'failed'
    );
  });
  it('compile failure -> "compile_error"; timeout wins over everything', () => {
    assert.equal(sandbox.decideStatus({ mode: 'tests', compileFailed: true, exitCode: 1, results: [] }), 'compile_error');
    assert.equal(sandbox.decideStatus({ mode: 'tests', timedOut: true, exitCode: 137, results: ok(3) }), 'timeout');
  });
  it('compiled languages print a compile-failure marker instead of running', () => {
    const cmd = sandbox.buildSandboxCommand(getLanguageAdapter('cpp'), 'solution.cpp', 5000).join(' ');
    assert.ok(cmd.includes(sandbox.COMPILE_FAILED_MARKER), cmd);
  });
});

// ---------------------------------------------------------------------------
// Fix 2.4 — the host compares answers; the sandbox never sees expected values
// ---------------------------------------------------------------------------
describe('Fix 2.4: results are decided outside the sandbox', () => {
  const cases = [
    { name: 'a', input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1] },
    { name: 'b', input: { nums: [3, 3], target: 6 }, expected: [0, 1] },
  ];
  const N = 'n0nce123';
  const line = (tag, payload) => `${N}:${tag}:${payload}`;

  it('expected answers are never written into the sandbox files (python + javascript)', () => {
    const secretCases = [{ name: 's', input: { x: 1 }, expected: 'EXPECTED_SENTINEL_9f3a' }];
    for (const lang of ['python', 'javascript']) {
      const { files } = sandbox.buildHarnessFiles(getLanguageAdapter(lang), 'def solve(x): return x', secretCases);
      for (const [name, content] of Object.entries(files)) {
        assert.ok(!content.includes('EXPECTED_SENTINEL_9f3a'), `${lang}: ${name} leaks the expected answer`);
      }
    }
  });

  it('a faked "all passed" line from user code is ignored -> every case fails', () => {
    const stdout = '{"executed":true,"results":[{"name":"a","passed":true},{"name":"b","passed":true}]}';
    const results = sandbox.compareResults(cases, sandbox.parseHarnessOutput(stdout, N));
    assert.equal(results.length, 2);
    assert.ok(results.every((r) => r.passed === false));
  });

  it('lines with a different nonce are ignored', () => {
    const stdout = ['WRONG:CASE:{"i":0,"actual":[0,1]}', 'WRONG:CASE:{"i":1,"actual":[0,1]}'].join('\n');
    const results = sandbox.compareResults(cases, sandbox.parseHarnessOutput(stdout, N));
    assert.ok(results.every((r) => r.passed === false));
  });

  it('correct answers pass and wrong answers fail, compared on the host', () => {
    const stdout = [line('READY', ''), line('CASE', '{"i":0,"actual":[0,1]}'), line('CASE', '{"i":1,"actual":[1,0]}')].join('\n');
    const results = sandbox.compareResults(cases, sandbox.parseHarnessOutput(stdout, N));
    assert.equal(results[0].passed, true);
    assert.equal(results[1].passed, false);
    assert.deepEqual(results[1].expected, [0, 1]);
  });

  it('duplicated result lines are treated as tampering -> all fail', () => {
    const stdout = [
      line('CASE', '{"i":0,"actual":[0,1]}'),
      line('CASE', '{"i":0,"actual":[0,1]}'),
      line('CASE', '{"i":1,"actual":[0,1]}'),
    ].join('\n');
    const results = sandbox.compareResults(cases, sandbox.parseHarnessOutput(stdout, N));
    assert.ok(results.every((r) => r.passed === false));
  });

  it('a missing result (crash / early exit) fails that case', () => {
    const stdout = line('CASE', '{"i":0,"actual":[0,1]}');
    const results = sandbox.compareResults(cases, sandbox.parseHarnessOutput(stdout, N));
    assert.equal(results[0].passed, true);
    assert.equal(results[1].passed, false);
    assert.ok(results[1].error);
  });
});
