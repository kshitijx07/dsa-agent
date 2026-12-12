import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import config from '../config/index.js';
import { getLanguageAdapter } from './languages.js';
import { DETERMINISTIC_TEST_SUITES } from './testSuites.js';
import { logger } from '../core/utils/logger.js';

const MAX_CODE_CHARS = 32000;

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

export function buildDockerSandboxArgs({ hostDir, image, cmd, memoryMb, cpuLimit, pidsLimit }) {
  return [
    'run',
    '--rm',
    '--network=none',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=32m',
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
  const runnableSource = cases.length > 0 ? buildTestHarnessCode(adapter.id, code, cases) : code;
  const fileName = adapter.id === 'java' ? 'Main.java' : `solution.${adapter.extension}`;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsa-sandbox-'));
  try {
    await fs.writeFile(path.join(tempDir, fileName), runnableSource, 'utf8');

    const shellCmd = adapter.compileCmd
      ? ['sh', '-c', `${adapter.compileCmd(fileName).join(' ')} && ${adapter.runCmd(fileName).join(' ')}`]
      : adapter.runCmd(fileName);

    const dockerArgs = buildDockerSandboxArgs({
      hostDir: tempDir,
      image: adapter.dockerImage,
      cmd: shellCmd,
      memoryMb: config.sandboxMemoryMb,
      cpuLimit: config.sandboxCpuLimit,
      pidsLimit: config.sandboxPidsLimit,
    });

    const proc = await runProcess('docker', dockerArgs, {
      timeoutMs: config.sandboxTimeoutMs,
      maxOutputBytes: config.sandboxMaxOutputBytes,
      stdin,
    });

    let parsedResults = [];
    let allPassed = proc.exitCode === 0 && !proc.timedOut;
    try {
      const lastLine = proc.stdout.trim().split(/\r?\n/).pop();
      if (lastLine && lastLine.startsWith('{')) {
        const parsed = JSON.parse(lastLine);
        if (Array.isArray(parsed.results) && parsed.results.length > 0) {
          parsedResults = parsed.results;
          allPassed = parsedResults.every((r) => r.passed);
        }
      }
    } catch {
      // Plain stdout program output; keep raw stdout
    }

    const executionStatus = proc.timedOut ? 'error' : allPassed ? 'passed' : 'failed';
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
      timedOut: proc.timedOut,
      truncated: proc.truncated,
      stdout: proc.stdout,
      stderr: proc.stderr,
      durationMs: proc.durationMs,
      results: parsedResults,
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
