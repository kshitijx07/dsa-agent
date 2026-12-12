import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const SCAN_DIRS = ['config', 'db', 'ingestion', 'prompts', 'execution', 'services', 'core', 'backend', 'eval', 'tests', 'scripts'];

async function collectJsFiles(dir) {
  const fullDir = path.resolve(dir);
  let entries;
  try {
    entries = await fs.readdir(fullDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    const p = path.join(fullDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectJsFiles(p)));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(p);
    }
  }
  return files;
}

async function main() {
  let checked = 0;
  for (const dir of SCAN_DIRS) {
    const files = await collectJsFiles(dir);
    for (const file of files) {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
      checked += 1;
    }
  }
  console.log(`✅ Syntax check passed for ${checked} JavaScript modules.`);
}

main().catch((err) => {
  console.error('❌ Lint failed:', err.message);
  process.exit(1);
});
