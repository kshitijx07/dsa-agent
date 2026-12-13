import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import config from '../config/index.js';
import { getLanguageAdapter, EXEC_SCRATCH_DIR } from './languages.js';

export { EXEC_SCRATCH_DIR };
import { DETERMINISTIC_TEST_SUITES } from './testSuites.js';
import { logger } from '../core/utils/logger.js';

const MAX_CODE_CHARS = 32000;

// Every sandbox container carries this label, so operators can find strays:
//   docker ps -a --filter label=dsa-sandbox=1
export const SANDBOX_CONTAINER_LABEL = 'dsa-sandbox=1';
// Extra wall-clock time on top of the run limit: container start-up, and compiling for C++/Java.
const STARTUP_MARGIN_MS = 5000;
const COMPILE_BUDGET_MS = 20000;
// Printed to stderr by the container shell when compilation fails (user code never ran).
export const COMPILE_FAILED_MARKER = '__DSA_SANDBOX_COMPILE_FAILED__';

/**
 * Final status of a run. "passed" requires that at least one test produced a result
 * and that every test passed. Code with no tests can never be "passed".
 *   mode: 'tests' (test cases were run) | 'program' (no test cases; plain program run)
 */
const HARNESS_LANGUAGES = new Set(['python', 'javascript']);

const STATUS_MESSAGES = {
  no_tests: 'Your code ran, but there were no test cases to check it against, so it was not marked as passed.',
  compile_error: 'Your code did not compile. See the compiler output for details.',
  timeout: 'Your code ran longer than the time limit and was stopped.',
};

export function decideStatus({ mode, timedOut = false, compileFailed = false, exitCode = 0, results = [] }) {
  if (timedOut) return 'timeout';
  if (compileFailed) return 'compile_error';
  if (mode === 'program') return exitCode === 0 ? 'no_tests' : 'failed';
  if (!Array.isArray(results) || results.length === 0) return 'failed';
  return results.every((r) => r && r.passed === true) ? 'passed' : 'failed';
}

function runProcess(bin, args, { timeoutMs, maxOutputBytes, stdin = '' } = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    const appendChunk = (target, chunk) => {
      if (target.length >= maxOutputBytes) {
        truncated = true;
        return target;
      }
      const next = target + chunk.toString('utf8');
      if (next.length > maxOutputBytes) {
        truncated = true;
        return next.slice(0, maxOutputBytes);
      }
      return next;
    };

    child.stdout.on('data', (d) => {
      stdout = appendChunk(stdout, d);
    });
    child.stderr.on('data', (d) => {
      stderr = appendChunk(stderr, d);
    });

    if (stdin) {
      child.stdin.write(stdin);
    }
    child.stdin.end();

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        exitCode: -1,
        stdout,
        stderr: err.message,
        durationMs: Date.now() - start,
        timedOut,
        truncated,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        exitCode: code ?? -1,
        stdout,
        stderr,
        durationMs: Date.now() - start,
        timedOut,
        truncated,
      });
    });
  });
}

export function buildDockerSandboxArgs({
  hostDir,
  image,
  cmd,
  memoryMb,
  cpuLimit,
  pidsLimit,
  containerName = null,
  execScratch = false,
}) {
  return [
    'run',
    '--rm',
    '-i', // forward stdin to the program
    ...(containerName ? ['--name', containerName] : []),
    '--label',
    SANDBOX_CONTAINER_LABEL,
    '--network=none',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=32m',
    // Only for compiled languages: a small exec-allowed dir for the compiled binary.
    // uid/gid match --user so the unprivileged user can write the binary there.
    ...(execScratch ? ['--tmpfs', `${EXEC_SCRATCH_DIR}:rw,exec,nosuid,size=64m,uid=65534,gid=65534,mode=0700`] : []),
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--user',
    '65534:65534',
    `--memory=${memoryMb}m`,
    `--memory-swap=${memoryMb}m`,
    `--cpus=${cpuLimit}`,
    `--pids-limit=${pidsLimit}`,
    '-v',
    `${hostDir}:/work:ro`,
    image,
    ...cmd,
  ];
}

/**
 * Command run inside the container. The run step is always wrapped in `timeout -s KILL`,
 * so the program is killed inside the container even if the host side fails to stop it.
 */
export function buildSandboxCommand(adapter, fileName, runTimeoutMs) {
  const seconds = Math.max(1, Math.ceil(runTimeoutMs / 1000));
  const guardedRun = ['timeout', '-s', 'KILL', String(seconds), ...adapter.runCmd(fileName)];
  if (adapter.compileCmd) {
    const compile = adapter.compileCmd(fileName).join(' ');
    return [
      'sh',
      '-c',
      `${compile} || { echo ${COMPILE_FAILED_MARKER} >&2; exit 1; }; exec ${guardedRun.join(' ')}`,
    ];
  }
  return guardedRun;
}

/** Total wall-clock budget for one `docker run`, measured on the host. */
export function hostDeadlineMs(adapter, runTimeoutMs) {
  return runTimeoutMs + STARTUP_MARGIN_MS + (adapter.compileCmd ? COMPILE_BUDGET_MS : 0);
}

/** Stop and delete a sandbox container. Safe to call when it is already gone. */
export async function forceRemoveContainer(containerName) {
  return runProcess('docker', ['rm', '-f', containerName], { timeoutMs: 15000, maxOutputBytes: 4096 });
}

function buildTestHarnessCode(language, userCode, testCases) {
  if (!Array.isArray(testCases) || testCases.length === 0) return userCode;
  if (language === 'javascript') {
    return `${userCode}\n\nconst __cases = ${JSON.stringify(testCases)};
const __fn = typeof solve === 'function' ? solve : (typeof twoSum === 'function' ? twoSum : null);
if (!__fn) { console.log(JSON.stringify({ executed: true, results: [] })); process.exit(0); }
const __results = __cases.map(tc => {
  const args = Object.values(tc.input || {});
  const actual = __fn(...args);
  const passed = JSON.stringify(actual) === JSON.stringify(tc.expected);
  return { name: tc.name, passed, expected: tc.expected, actual };
});
console.log(JSON.stringify({ executed: true, results: __results }));`;
  }
  if (language === 'python') {
    return `import json\n${userCode}\n\n__cases = json.loads(${JSON.stringify(JSON.stringify(testCases))})
__fn = globals().get('solve')
if __fn is None:
    print(json.dumps({"executed": True, "results": []}))
else:
    __results = []
    for tc in __cases:
        args = list((tc.get("input") or {}).values())
        actual = __fn(*args)
        __results.append({"name": tc.get("name"), "passed": actual == tc.get("expected"), "expected": tc.get("expected"), "actual": actual})
    print(json.dumps({"executed": True, "results": __results}))`;
  }
  return userCode;
}

/**
 * Executes submitted code ONLY in an isolated Docker ephemeral container when SANDBOX_MODE=docker.
 * Never executes arbitrary code in the Node.js Express or LangGraph process.
 */
export async function executeInSandbox({
  code,
  language,
  problemKey = null,
  testCases = null,
  stdin = '',
  traceId = 'N/A',
} = {}) {
  const adapter = getLanguageAdapter(language);

  if (!code || typeof code !== 'string' || code.length > MAX_CODE_CHARS) {
    throw new Error(`Code must be a non-empty string under ${MAX_CODE_CHARS} characters.`);
  }

  if (config.sandboxMode !== 'docker') {
    return {
      executed: false,
      executionStatus: 'disabled',
      language: adapter.id,
      staticOnly: true,
      message: 'Runtime sandbox execution is disabled (SANDBOX_MODE=disabled). Only static analysis was performed.',
      results: [],
      durationMs: 0,
    };
  }

  const cases = testCases || (problemKey ? DETERMINISTIC_TEST_SUITES[problemKey] : null) || [];
  // 'tests' only when there are cases AND this language has a test harness; otherwise the
  // code is run as a plain program and can at best be "no_tests".
  const mode = cases.length > 0 && HARNESS_LANGUAGES.has(adapter.id) ? 'tests' : 'program';
  const runnableSource = mode === 'tests' ? buildTestHarnessCode(adapter.id, code, cases) : code;
  const fileName = adapter.id === 'java' ? 'Main.java' : `solution.${adapter.extension}`;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsa-sandbox-'));
  try {
    await fs.writeFile(path.join(tempDir, fileName), runnableSource, 'utf8');

    const containerName = `dsa-sbx-${crypto.randomUUID()}`;
    const dockerArgs = buildDockerSandboxArgs({
      hostDir: tempDir,
      image: adapter.dockerImage,
      cmd: buildSandboxCommand(adapter, fileName, config.sandboxTimeoutMs),
      memoryMb: config.sandboxMemoryMb,
      cpuLimit: config.sandboxCpuLimit,
      pidsLimit: config.sandboxPidsLimit,
      containerName,
      execScratch: Boolean(adapter.needsExecScratch),
    });

    const proc = await runProcess('docker', dockerArgs, {
      timeoutMs: hostDeadlineMs(adapter, config.sandboxTimeoutMs),
      maxOutputBytes: config.sandboxMaxOutputBytes,
      stdin,
    });

    // Killing the `docker` client does NOT stop the container. Remove it explicitly.
    if (proc.timedOut) {
      const removal = await forceRemoveContainer(containerName);
      if (removal.exitCode !== 0) {
        logger.error({ event: 'sandbox_container_remove_failed', traceId, containerName, error: removal.stderr });
      }
    }
    // Exit 137 = SIGKILL from the in-container `timeout` (or the memory limit). Treat a kill
    // that happened at/after the run limit as a timeout.
    const killedByInnerTimeout = proc.exitCode === 137 && proc.durationMs >= config.sandboxTimeoutMs;
    const timedOut = proc.timedOut || killedByInnerTimeout;

    let parsedResults = [];
    try {
      const lastLine = proc.stdout.trim().split(/\r?\n/).pop();
      if (lastLine && lastLine.startsWith('{')) {
        const parsed = JSON.parse(lastLine);
        if (Array.isArray(parsed.results)) {
          parsedResults = parsed.results;
        }
      }
    } catch {
      // Plain stdout program output; keep raw stdout
    }

    const compileFailed = Boolean(adapter.compileCmd) && String(proc.stderr || '').includes(COMPILE_FAILED_MARKER);
    const executionStatus = decideStatus({ mode, timedOut, compileFailed, exitCode: proc.exitCode, results: parsedResults });
    const message = STATUS_MESSAGES[executionStatus] || null;
    logger.info({
      event: 'sandbox_execution',
      traceId,
      language: adapter.id,
      executionStatus,
      durationMs: proc.durationMs,
    });

    return {
      executed: true,
      executionStatus,
      language: adapter.id,
      exitCode: proc.exitCode,
      timedOut,
      containerName,
      truncated: proc.truncated,
      stdout: proc.stdout,
      stderr: proc.stderr,
      durationMs: proc.durationMs,
      results: parsedResults,
      message,
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
