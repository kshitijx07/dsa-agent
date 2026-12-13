import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Guards against the example env drifting away from the real dev-server port.
// If CORS_ORIGINS does not include the Vite origin, every browser POST
// (including login) from `npm run dev` is rejected with 403.

function readViteDevPort() {
  const src = fs.readFileSync(new URL('../../vite.config.js', import.meta.url), 'utf8');
  const match = src.match(/server\s*:\s*\{[^}]*?port\s*:\s*(\d+)/s);
  assert.ok(match, 'vite.config.js must declare server.port');
  return Number(match[1]);
}

function readCorsOrigins(envFile) {
  const src = fs.readFileSync(new URL(`../../${envFile}`, import.meta.url), 'utf8');
  const line = src.split(/\r?\n/).find((l) => l.startsWith('CORS_ORIGINS='));
  assert.ok(line, `${envFile} must define CORS_ORIGINS`);
  return line
    .slice('CORS_ORIGINS='.length)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

describe('Local dev configuration', () => {
  const port = readViteDevPort();

  for (const envFile of ['.env.example', '.env.test.example']) {
    it(`${envFile} CORS_ORIGINS allows the Vite dev server origin (port ${port})`, () => {
      const origins = readCorsOrigins(envFile);
      assert.ok(origins.includes(`http://localhost:${port}`), `missing http://localhost:${port} in ${origins.join(', ')}`);
      assert.ok(origins.includes(`http://127.0.0.1:${port}`), `missing http://127.0.0.1:${port} in ${origins.join(', ')}`);
    });
  }
});
