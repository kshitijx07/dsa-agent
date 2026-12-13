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

export const HARNESS_LANGUAGES = new Set([...Object.keys(RUNNER_SOURCES), 'cpp', 'java']);

// ---------------------------------------------------------------------------
// Type inference from test data (for statically typed languages: C++ and Java)
// A type is { base: 'int'|'long'|'double'|'bool'|'string'|'unknown', depth: 0..2, flexible? }
// ---------------------------------------------------------------------------
const INT32_MAX = 2147483647;

function inferValueType(v) {
  if (typeof v === 'boolean') return { base: 'bool', depth: 0 };
  if (typeof v === 'string') return { base: 'string', depth: 0 };
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (!Number.isInteger(v)) return { base: 'double', depth: 0 };
    return { base: Math.abs(v) <= INT32_MAX ? 'int' : 'long', depth: 0 };
  }
  if (Array.isArray(v)) {
    if (v.length === 0) return { base: 'unknown', depth: 1, flexible: true };
    let t = null;
    for (const el of v) {
      const et = inferValueType(el);
      if (!et) return null;
      t = t ? mergeTypes(t, et) : et;
      if (!t) return null;
    }
    if (t.depth >= 2) return null; // at most 2-D
    return { base: t.base, depth: t.depth + 1 };
  }
  return null; // objects, null, NaN: not supported for typed languages
}

function mergeBase(a, b) {
  if (a === b) return a;
  if (a === 'unknown') return b;
  if (b === 'unknown') return a;
  const nums = ['int', 'long', 'double'];
  if (nums.includes(a) && nums.includes(b)) return nums[Math.max(nums.indexOf(a), nums.indexOf(b))];
  return null;
}

function mergeTypes(a, b) {
  if (!a || !b) return null;
  let depth;
  if (a.depth === b.depth) depth = a.depth;
  else if (a.flexible && b.depth >= 1) depth = b.depth; // [] fits any array depth
  else if (b.flexible && a.depth >= 1) depth = a.depth;
  else return null;
  const base = mergeBase(a.base, b.base);
  if (!base) return null;
  return { base, depth, flexible: Boolean(a.flexible && b.flexible) };
}

function finalize(t) {
  return t ? { base: t.base === 'unknown' ? 'int' : t.base, depth: t.depth } : null;
}

/** { params: Type[], returns: Type } from all cases, or null when the data has no static shape. */
export function inferSignature(cases) {
  const argLists = caseArguments(cases);
  const arity = argLists[0]?.length ?? 0;
  if (argLists.some((a) => a.length !== arity)) return null;
  const params = [];
  for (let p = 0; p < arity; p++) {
    let t = null;
    for (const args of argLists) {
      const vt = inferValueType(args[p]);
      t = t ? mergeTypes(t, vt) : vt;
      if (!t) return null;
    }
    params.push(finalize(t));
  }
  let ret = null;
  for (const tc of cases) {
    const vt = inferValueType(tc?.expected);
    ret = ret ? mergeTypes(ret, vt) : vt;
    if (!ret) return null;
  }
  return { params, returns: finalize(ret) };
}

export function describeType(t) {
  return `${t.base}${'[]'.repeat(t.depth)}`;
}

function numberLiteral(v, base, lang) {
  if (base === 'double') {
    const s = String(v);
    return /[.eE]/.test(s) ? s : `${s}.0`;
  }
  if (base === 'long') return `${v}${lang === 'cpp' ? 'LL' : 'L'}`;
  return String(v);
}

function scalarLiteral(v, base, lang) {
  if (base === 'bool') return v ? 'true' : 'false';
  if (base === 'string') return JSON.stringify(String(v));
  return numberLiteral(v, base, lang);
}

// ---- C++ ------------------------------------------------------------------
const CPP_BASE = { int: 'int', long: 'long long', double: 'double', bool: 'bool', string: 'std::string' };
function cppType(t) {
  let s = CPP_BASE[t.base];
  for (let d = 0; d < t.depth; d++) s = `std::vector<${s}>`;
  return s;
}
function cppLiteral(v, t) {
  if (t.depth === 0) return scalarLiteral(v, t.base, 'cpp');
  const inner = { base: t.base, depth: t.depth - 1 };
  return `{${v.map((el) => cppLiteral(el, inner)).join(', ')}}`;
}

const CPP_JSON_WRITER = `
static void __dsa_jw(std::ostream& o, bool v) { o << (v ? "true" : "false"); }
static void __dsa_jw(std::ostream& o, char c) { o << '"' << c << '"'; }
template <class T>
typename std::enable_if<std::is_integral<T>::value>::type __dsa_jw(std::ostream& o, T v) { o << static_cast<long long>(v); }
static void __dsa_jw(std::ostream& o, double v) {
  if (!std::isfinite(v)) { o << "null"; return; }
  std::ostringstream s; s << std::setprecision(17) << v; o << s.str();
}
static void __dsa_jw(std::ostream& o, float v) { __dsa_jw(o, static_cast<double>(v)); }
static void __dsa_jw(std::ostream& o, const std::string& s) {
  o << '"';
  for (unsigned char c : s) {
    switch (c) {
      case '"': o << "\\\\\\""; break;
      case '\\\\': o << "\\\\\\\\"; break;
      case '\\n': o << "\\\\n"; break;
      case '\\r': o << "\\\\r"; break;
      case '\\t': o << "\\\\t"; break;
      default:
        if (c < 0x20) { char b[8]; std::snprintf(b, sizeof b, "\\\\u%04x", c); o << b; }
        else o << c;
    }
  }
  o << '"';
}
static void __dsa_jw(std::ostream& o, const char* s) { __dsa_jw(o, std::string(s)); }
template <class T> void __dsa_jw(std::ostream& o, const std::vector<T>& v) {
  o << '[';
  for (size_t i = 0; i < v.size(); i++) { if (i) o << ','; __dsa_jw(o, static_cast<T>(v[i])); }
  o << ']';
}
`;

// Common headers instead of <bits/stdc++.h>: compiles faster and in far less memory.
// User code may still include <bits/stdc++.h> itself (C++ runs get 256 MB for that).
const CPP_PRELUDE_HEADERS = [
  'algorithm', 'array', 'climits', 'cmath', 'cstdint', 'cstdio', 'cstring', 'deque', 'functional',
  'iomanip', 'iostream', 'list', 'map', 'numeric', 'queue', 'set', 'sstream', 'stack', 'stdexcept',
  'string', 'tuple', 'type_traits', 'unordered_map', 'unordered_set', 'utility', 'vector',
]
  .map((h) => `#include <${h}>`)
  .join('\n');

function buildCppSource(code, cases, sig) {
  const argLists = caseArguments(cases);
  const blocks = argLists.map((args, i) => {
    const decls = args.map((v, p) => `    ${cppType(sig.params[p])} a${p} = ${cppLiteral(v, sig.params[p])};`).join('\n');
    const call = `__sol.solve(${args.map((_, p) => `a${p}`).join(', ')})`;
    return `  {
    std::ostringstream __o;
    try {
${decls}
    Solution __sol;
    auto __r = ${call};
    __o << "{\\"i\\":${i},\\"actual\\":"; __dsa_jw(__o, __r); __o << "}";
    } catch (const std::exception& __e) {
      __o.str(""); __o << "{\\"i\\":${i},\\"error\\":"; __dsa_jw(__o, std::string(__e.what())); __o << "}";
    } catch (...) {
      __o.str(""); __o << "{\\"i\\":${i},\\"error\\":\\"unknown exception\\"}";
    }
    __dsa_emit("CASE", __o.str());
  }`;
  });
  return `${CPP_PRELUDE_HEADERS}
using namespace std;
#line 1 "solution.cpp"
${code}
#line 1 "dsa_harness.cpp"
${CPP_JSON_WRITER}
static std::string __dsa_nonce;
static void __dsa_emit(const char* tag, const std::string& payload) {
  std::cout << __dsa_nonce << ':' << tag << ':' << payload << '\\n' << std::flush;
}
int main() {
  std::getline(std::cin, __dsa_nonce);
  while (!__dsa_nonce.empty() && (__dsa_nonce.back() == '\\r' || __dsa_nonce.back() == ' ')) __dsa_nonce.pop_back();
  __dsa_emit("READY", "");
${blocks.join('\n')}
  return 0;
}
`;
}

// ---- Java -----------------------------------------------------------------
const JAVA_BASE = { int: 'int', long: 'long', double: 'double', bool: 'boolean', string: 'String' };
function javaType(t) {
  return `${JAVA_BASE[t.base]}${'[]'.repeat(t.depth)}`;
}
function javaArrayInit(v, t) {
  if (t.depth === 0) return scalarLiteral(v, t.base, 'java');
  const inner = { base: t.base, depth: t.depth - 1 };
  return `{${v.map((el) => javaArrayInit(el, inner)).join(', ')}}`;
}
function javaLiteral(v, t) {
  if (t.depth === 0) return scalarLiteral(v, t.base, 'java');
  return `new ${javaType(t)} ${javaArrayInit(v, t)}`;
}

function buildJavaMain(cases, sig) {
  const argLists = caseArguments(cases);
  const blocks = argLists.map((args, i) => {
    const decls = args.map((v, p) => `      ${javaType(sig.params[p])} a${p} = ${javaLiteral(v, sig.params[p])};`).join('\n');
    const call = `new Solution().solve(${args.map((_, p) => `a${p}`).join(', ')})`;
    return `    try {
${decls}
      Object r = ${call};
      emit("CASE", "{\\"i\\":${i},\\"actual\\":" + json(r) + "}");
    } catch (Throwable t) {
      emit("CASE", "{\\"i\\":${i},\\"error\\":" + str(String.valueOf(t)) + "}");
    }`;
  });
  return `import java.lang.reflect.Array;

public class Main {
  static String nonce = "";
  static final java.io.PrintStream OUT = System.out;

  static void emit(String tag, String payload) {
    OUT.println(nonce + ":" + tag + ":" + payload);
    OUT.flush();
  }

  static String str(String s) {
    StringBuilder b = new StringBuilder("\\"");
    for (int k = 0; k < s.length(); k++) {
      char c = s.charAt(k);
      switch (c) {
        case '"': b.append("\\\\\\""); break;
        case '\\\\': b.append("\\\\\\\\"); break;
        case '\\n': b.append("\\\\n"); break;
        case '\\r': b.append("\\\\r"); break;
        case '\\t': b.append("\\\\t"); break;
        default:
          if (c < 0x20) b.append(String.format("\\\\u%04x", (int) c));
          else b.append(c);
      }
    }
    return b.append('"').toString();
  }

  static String json(Object v) {
    if (v == null) return "null";
    if (v instanceof Boolean || v instanceof Integer || v instanceof Long || v instanceof Short || v instanceof Byte) return v.toString();
    if (v instanceof Double || v instanceof Float) {
      double d = ((Number) v).doubleValue();
      return (Double.isNaN(d) || Double.isInfinite(d)) ? "null" : Double.toString(d);
    }
    if (v instanceof Character || v instanceof CharSequence) return str(v.toString());
    if (v.getClass().isArray()) {
      StringBuilder b = new StringBuilder("[");
      int n = Array.getLength(v);
      for (int k = 0; k < n; k++) { if (k > 0) b.append(','); b.append(json(Array.get(v, k))); }
      return b.append(']').toString();
    }
    if (v instanceof Iterable) {
      StringBuilder b = new StringBuilder("[");
      boolean first = true;
      for (Object o : (Iterable<?>) v) { if (!first) b.append(','); b.append(json(o)); first = false; }
      return b.append(']').toString();
    }
    throw new IllegalArgumentException("The answer must be plain data (numbers, text, true/false, arrays, lists).");
  }

  public static void main(String[] args) throws Exception {
    java.io.BufferedReader in = new java.io.BufferedReader(new java.io.InputStreamReader(System.in));
    String n = in.readLine();
    nonce = n == null ? "" : n.trim();
    emit("READY", "");
${blocks.join('\n')}
  }
}
`;
}

const CPP_HAS_MAIN = /\bint\s+main\s*\(/;
const JAVA_HAS_MAIN = /\bstatic\s+void\s+main\s*\(/;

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
  const program = (note = null) => ({ files: { [plainFile]: code }, entryFile: plainFile, mode: 'program', note });
  if (!Array.isArray(cases) || cases.length === 0 || !HARNESS_LANGUAGES.has(adapter.id)) {
    return program();
  }

  if (adapter.id === 'cpp' || adapter.id === 'java') {
    const hasMain = adapter.id === 'cpp' ? CPP_HAS_MAIN.test(code) : JAVA_HAS_MAIN.test(code);
    if (hasMain) {
      return program('Your code has its own main(), so it was run as a plain program without tests. To run the tests, write class Solution with a solve(...) method instead.');
    }
    const sig = inferSignature(cases);
    if (!sig) {
      return program('This problem\'s test data cannot be used with typed languages yet, so the code was run without tests.');
    }
    if (adapter.id === 'cpp') {
      return { files: { 'solution.cpp': buildCppSource(code, cases, sig) }, entryFile: 'solution.cpp', mode: 'tests', signature: sig };
    }
    return {
      files: { 'Solution.java': code, 'Main.java': buildJavaMain(cases, sig) },
      entryFile: 'Main.java',
      mode: 'tests',
      signature: sig,
    };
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

const FLOAT_TOLERANCE = 1e-6;

export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    // Integers must match exactly; decimals within a small relative tolerance.
    if (Number.isInteger(a) && Number.isInteger(b)) return false;
    return Math.abs(a - b) <= FLOAT_TOLERANCE * Math.max(1, Math.abs(b));
  }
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
