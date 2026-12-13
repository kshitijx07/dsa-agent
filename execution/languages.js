// /tmp in the sandbox is mounted noexec, so compiled binaries cannot run from there.
// Compiled languages get this separate small tmpfs that allows execution (see sandboxRunner).
export const EXEC_SCRATCH_DIR = '/sandbox-bin';

export const LANGUAGE_ADAPTERS = Object.freeze({
  python: {
    id: 'python',
    label: 'Python 3',
    extension: 'py',
    dockerImage: 'python:3.12-alpine',
    compileCmd: null,
    runCmd: (fileName) => ['python3', '-I', `/work/${fileName}`],
    defaultTemplate: 'def solve(data):\n    # Write your solution here\n    return data\n',
  },
  javascript: {
    id: 'javascript',
    label: 'JavaScript (Node 22)',
    extension: 'js',
    dockerImage: 'node:22-alpine',
    compileCmd: null,
    runCmd: (fileName) => ['node', `/work/${fileName}`],
    defaultTemplate: 'function solve(data) {\n  // Write your solution here\n  return data;\n}\n',
  },
  cpp: {
    id: 'cpp',
    label: 'C++17 (g++)',
    extension: 'cpp',
    dockerImage: 'gcc:13-bookworm',
    needsExecScratch: true,
    compileCmd: (fileName) => ['g++', '-std=c++17', '-O2', `/work/${fileName}`, '-o', `${EXEC_SCRATCH_DIR}/a.out`],
    runCmd: () => [`${EXEC_SCRATCH_DIR}/a.out`],
    defaultTemplate: '#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    return 0;\n}\n',
  },
  java: {
    id: 'java',
    label: 'Java 21',
    extension: 'java',
    dockerImage: 'eclipse-temurin:21-jdk-alpine',
    compileCmd: (fileName) => ['javac', '-d', '/tmp', `/work/${fileName}`],
    runCmd: () => ['java', '-cp', '/tmp', 'Main'],
    defaultTemplate: 'public class Main {\n    public static void main(String[] args) {\n        // Write your solution here\n    }\n}\n',
  },
});

export const ALLOWED_LANGUAGES = Object.freeze(Object.keys(LANGUAGE_ADAPTERS));

export function getLanguageAdapter(language) {
  const normalized = String(language || '').toLowerCase().trim();
  const aliasMap = {
    py: 'python',
    python3: 'python',
    js: 'javascript',
    node: 'javascript',
    'c++': 'cpp',
  };
  const key = aliasMap[normalized] || normalized;
  const adapter = LANGUAGE_ADAPTERS[key];
  if (!adapter) {
    throw new Error(`Unsupported or disallowed language '${language}'. Allowed: ${ALLOWED_LANGUAGES.join(', ')}`);
  }
  return adapter;
}
