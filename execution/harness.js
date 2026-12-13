// Host-side half of the sandbox test harness.
//
// Trust model: user code runs in the same process as the in-container runner, so nothing
// the container prints can be trusted as a verdict. Therefore:
//   1. Only test INPUTS go into the sandbox. Expected answers never leave the host.
//   2. The runner prints each actual answer on a line tagged with a random per-run nonce
//      (sent on stdin before user code loads). All other output is ignored.
//   3. The host compares actual vs expected itself. Missing or duplicated lines fail.
// Faking a pass therefore requires producing the correct answers.
import crypto from 'node:crypto';
import fs from 'node:fs';

const RUNNER_SOURCES = {
  python: fs.readFileSync(new URL('./harness/runner.py', import.meta.url), 'utf8'),
  javascript: fs.readFileSync(new URL('./harness/runner.js', import.meta.url), 'utf8'),
};

export const HARNESS_LANGUAGES = new Set(Object.keys(RUNNER_SOURCES));

export function newNonce() {
  return crypto.randomBytes(16).toString('hex');
}

/** Test inputs only, as positional argument lists. Expected values are deliberately dropped. */
export function caseArguments(cases) {
  return cases.map((tc) => {
    const input = tc?.input ?? {};
    return Array.isArray(input) ? input : Object.values(input);
  });
}

/**
 * Files to place in the read-only /work mount.
 * Returns { files: { name: content }, entryFile, mode } where mode is 'tests' or 'program'.
 */
export function buildHarnessFiles(adapter, code, cases = []) {
  const plainFile = adapter.id === 'java' ? 'Main.java' : `solution.${adapter.extension}`;
  if (!Array.isArray(cases) || cases.length === 0 || !HARNESS_LANGUAGES.has(adapter.id)) {
    return { files: { [plainFile]: code }, entryFile: plainFile, mode: 'program' };
  }
  const runnerFile = `runner.${adapter.extension}`;
  return {
    files: {
      [`solution.${adapter.extension}`]: code,
      [runnerFile]: RUNNER_SOURCES[adapter.id],
      'cases.json': JSON.stringify(caseArguments(cases)),
    },
    entryFile: runnerFile,
    mode: 'tests',
  };
}

function safeJson(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, value: null };
  }
}

/** Read only the nonce-tagged lines the runner printed. */
export function parseHarnessOutput(stdout, nonce) {
  const parsed = {
    ready: false,
    compileError: null,
    loadError: null,
    noEntry: null,
    cases: new Map(),
    duplicate: false,
    userStdout: '',
  };
  const prefix = `${nonce}:`;
  const userLines = [];
  for (const raw of String(stdout || '').split(/\r?\n/)) {
    if (!nonce || !raw.startsWith(prefix)) {
      userLines.push(raw);
      continue;
    }
    const rest = raw.slice(prefix.length);
    const sep = rest.indexOf(':');
    const tag = sep === -1 ? rest : rest.slice(0, sep);
    const payload = sep === -1 ? '' : rest.slice(sep + 1);
    if (tag === 'READY') parsed.ready = true;
    else if (tag === 'COMPILE_ERROR') parsed.compileError = safeJson(payload).value || 'Compile error';
    else if (tag === 'LOAD_ERROR') parsed.loadError = safeJson(payload).value || 'Error while loading code';
    else if (tag === 'NO_ENTRY') parsed.noEntry = safeJson(payload).value || 'No solve() found';
    else if (tag === 'CASE') {
      const j = safeJson(payload);
      if (!j.ok || !j.value || !Number.isInteger(j.value.i)) continue;
      if (parsed.cases.has(j.value.i)) parsed.duplicate = true;
      parsed.cases.set(j.value.i, j.value);
    }
  }
  parsed.userStdout = userLines.join('\n');
  return parsed;
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

/** Host-side verdict for every test case. */
export function compareResults(cases, parsed) {
  return cases.map((tc, i) => {
    const base = { name: tc?.name || `case_${i + 1}`, expected: tc?.expected };
    if (parsed.duplicate) {
      return { ...base, passed: false, actual: null, error: 'Result lines were duplicated, so the output cannot be trusted.' };
    }
    const line = parsed.cases.get(i);
    if (!line) {
      const why = parsed.compileError || parsed.loadError || parsed.noEntry || 'No result: the program crashed or exited before this test.';
      return { ...base, passed: false, actual: null, error: String(why) };
    }
    if (line.error !== undefined) {
      return { ...base, passed: false, actual: null, error: String(line.error) };
    }
    return { ...base, passed: deepEqual(line.actual, tc?.expected), actual: line.actual };
  });
}
