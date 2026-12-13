// Offline checks of the deployment files (docker compose, Kubernetes, Terraform, CI).
// Nothing here talks to AWS or a cluster: the files are read as text, and docker compose only renders its config.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

function dockerComposeAvailable() {
  const r = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' });
  return r.status === 0;
}

describe('Fix 5.5: docker compose uses one database password setting', () => {
  it('no service hard-codes the database user, password or name', () => {
    const compose = read('docker-compose.yml');
    const urls = compose.split('\n').filter((l) => /DATABASE_URL:/.test(l));
    assert.equal(urls.length, 3, 'migrate, api and worker each have a DATABASE_URL');
    for (const line of urls) {
      assert.match(line, /\$\{POSTGRES_USER/, `user comes from POSTGRES_USER: ${line.trim().split(':')[0]}`);
      assert.match(line, /\$\{POSTGRES_PASSWORD/, 'password comes from POSTGRES_PASSWORD');
      assert.match(line, /\$\{POSTGRES_DB/, 'database name comes from POSTGRES_DB');
    }
    const health = compose.split('\n').find((l) => l.includes('pg_isready'));
    assert.doesNotMatch(health, /-U postgres -d dsa_intelligence/, 'health check follows the same settings');
  });

  it('a custom POSTGRES_PASSWORD reaches every service (docker compose config)', { skip: !dockerComposeAvailable() && 'docker not available' }, () => {
    const probe = 'probe-pw-5f3a';
    const r = spawnSync('docker', ['compose', 'config', '--format', 'json'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, POSTGRES_PASSWORD: probe, POSTGRES_USER: 'probe_user', POSTGRES_DB: 'probe_db' },
    });
    assert.equal(r.status, 0, 'docker compose config succeeds');
    const cfg = JSON.parse(r.stdout);
    assert.equal(cfg.services.postgres.environment.POSTGRES_PASSWORD, probe);
    for (const svc of ['migrate', 'api', 'worker']) {
      const url = cfg.services[svc].environment.DATABASE_URL;
      assert.ok(url.includes(`probe_user:${probe}@`) && url.endsWith('/probe_db'), `${svc} uses the same login and database`);
    }
  });
});
