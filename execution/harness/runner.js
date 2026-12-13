// Sandbox test runner for JavaScript. Runs INSIDE the container.
//
// It only receives the test INPUTS (/work/cases.json). Expected answers stay on the host,
// which compares them itself, so user code cannot mark itself as "passed".
// Every line it prints starts with a per-run nonce read from stdin before user code loads;
// the host ignores all other output.
'use strict';
const fs = require('fs');
const vm = require('vm');

let NONCE = '';
try {
  NONCE = fs.readFileSync(0, 'utf8').split('\n')[0].trim();
} catch {
  NONCE = '';
}
const write = process.stdout.write.bind(process.stdout);
const stringify = JSON.stringify;
const emit = (tag, payload = '') => write(`${NONCE}:${tag}:${payload}\n`);
const errText = (e) => String((e && e.message) || e).slice(0, 300);

const CASES = JSON.parse(fs.readFileSync('/work/cases.json', 'utf8'));
const source = fs.readFileSync('/work/solution.js', 'utf8');

emit('READY');

try {
  new vm.Script(source, { filename: 'solution.js' });
} catch (e) {
  emit('COMPILE_ERROR', stringify(errText(e)));
  process.exit(1);
}

try {
  vm.runInThisContext(source, { filename: 'solution.js' });
} catch (e) {
  emit('LOAD_ERROR', stringify(errText(e)));
  process.exit(1);
}

const fn = vm.runInThisContext(`(
  typeof solve === 'function' ? solve
  : typeof Solution === 'function' ? (() => { const o = new Solution(); return typeof o.solve === 'function' ? o.solve.bind(o) : null; })()
  : typeof twoSum === 'function' ? twoSum
  : null
)`);
if (!fn) {
  emit('NO_ENTRY', stringify('Define a function solve(...) or a class Solution with a method solve(...).'));
  process.exit(1);
}

(async () => {
  for (let i = 0; i < CASES.length; i++) {
    let actual;
    try {
      actual = fn(...CASES[i]);
      if (actual && typeof actual.then === 'function') actual = await actual;
    } catch (e) {
      emit('CASE', stringify({ i, error: errText(e) }));
      continue;
    }
    let payload;
    try {
      payload = stringify({ i, actual: actual === undefined ? null : actual });
    } catch {
      payload = stringify({ i, error: 'The answer must be plain data (numbers, text, true/false, lists).' });
    }
    emit('CASE', payload);
  }
})();
