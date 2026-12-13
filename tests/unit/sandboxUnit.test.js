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
