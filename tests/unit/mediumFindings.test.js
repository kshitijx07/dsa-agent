// Phase 6.7 Medium findings. Each test failed before its fix.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LLMHarness } from '../../prompts/llmHarness.js';

const never = () => new Promise(() => {});

describe('M2: a model call that stops answering is timed out', () => {
  it('a stream that sends one chunk and then goes silent fails within the timeout', async () => {
    let closed = false;
    const fakeClient = () => ({
      models: {
        async generateContentStream() {
          return {
            [Symbol.asyncIterator]() {
              let sent = false;
              return {
                next() {
                  if (!sent) { sent = true; return Promise.resolve({ value: { text: 'Bin' }, done: false }); }
                  return never();
                },
                return() { closed = true; return Promise.resolve({ done: true }); },
              };
            },
          };
        },
      },
    });
    const llm = new LLMHarness({ apiKeys: ['k'], timeoutMs: 150, maxRetries: 1, clientFactory: fakeClient });
    const tokens = [];
    const started = Date.now();
    await assert.rejects(llm.generateStream({ contents: [], onToken: (t) => tokens.push(t) }), /timed out/);
    assert.ok(Date.now() - started < 1500, 'gave up near the timeout');
    assert.deepEqual(tokens, ['Bin']);
    assert.equal(closed, true, 'the stalled stream was closed');
  });

  it('a non-streaming call that never answers fails within the timeout', async () => {
    const fakeClient = () => ({ models: { generateContent: never } });
    const llm = new LLMHarness({ apiKeys: ['k'], timeoutMs: 100, maxRetries: 1, clientFactory: fakeClient });
    await assert.rejects(llm.generate({ contents: [] }), /timed out/);
  });
});

describe('M4: re-running a deploy of the same commit does not fail on the ECR push', () => {
  it('build, scan and push are skipped when the image tag already exists', async () => {
    const { readFileSync } = await import('node:fs');
    const wf = readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.match(wf, /id: check-image[\s\S]*aws ecr describe-images --repository-name dsa-swarm-app --image-ids imageTag="\$IMAGE_TAG"/);
    for (const step of ['Build Immutable Container Image', 'Run Blocking Trivy Vulnerability Scan', 'Push Immutable Image Tag to Amazon ECR']) {
      assert.match(wf, new RegExp(`- name: ${step}\\n\\s+if: steps\\.check-image\\.outputs\\.exists != 'true'`), step);
    }
    assert.ok(wf.indexOf('id: check-image') < wf.indexOf('- name: Build Immutable Container Image'));
    // Without this permission the check would silently say "not there" and the push would fail again.
    const iam = readFileSync(new URL('../../terraform/modules/iam_oidc/main.tf', import.meta.url), 'utf8');
    assert.match(iam, /"ecr:DescribeImages"/);
  });
});

describe('M5: the app keeps working after RDS rotates its password', () => {
  it('with DB_HOST set, each new connection reads the password file again', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const { buildPoolOptions } = await import('../../db/pool.js');
    const dir = mkdtempSync(join(tmpdir(), 'dbpw-'));
    const file = join(dir, 'DB_PASSWORD');
    writeFileSync(file, 'first-password\n');
    const opts = buildPoolOptions({
      databaseUrl: 'postgresql://ignored', dbHost: 'db.internal', dbPort: 5432, dbName: 'dsa_intelligence',
      dbUser: 'dsa_admin', dbPasswordFile: file, dbSsl: 'require', pgPoolMax: 5,
    });
    assert.equal(opts.connectionString, undefined, 'parts win over DATABASE_URL');
    assert.equal(opts.host, 'db.internal');
    assert.equal(opts.user, 'dsa_admin');
    assert.equal(typeof opts.password, 'function');
    assert.equal(await opts.password(), 'first-password');
    writeFileSync(file, 'rotated-password\n');
    assert.equal(await opts.password(), 'rotated-password', 'picked up without a restart');
    assert.ok(opts.ssl, 'TLS on for RDS');
  });

  it('without DB_HOST the local DATABASE_URL is used as before', async () => {
    const { buildPoolOptions } = await import('../../db/pool.js');
    const opts = buildPoolOptions({ databaseUrl: 'postgresql://u:p@localhost:5432/x', pgPoolMax: 3 });
    assert.equal(opts.connectionString, 'postgresql://u:p@localhost:5432/x');
  });

  it('the cluster gets the rotating RDS credentials, not a fixed DATABASE_URL', async () => {
    const { readFileSync } = await import('node:fs');
    const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const es = read('k8s/external-secrets.yaml');
    assert.match(es, /name: dsa-db-credentials[\s\S]*key: REPLACE_WITH_DB_MASTER_SECRET_ARN\s+property: password/);
    for (const f of ['k8s/deployment.yaml', 'k8s/worker-deployment.yaml', 'k8s/migrate-job.yaml']) {
      const m = read(f);
      assert.match(m, /name: DB_HOST\s+value: "REPLACE_WITH_DB_HOST"/, f);
      assert.match(m, /name: DB_PASSWORD_FILE\s+value: "\/var\/run\/secrets\/db\/DB_PASSWORD"/, f);
      assert.match(m, /secretName: dsa-db-credentials/, f);
    }
    const eks = read('terraform/modules/eks/main.tf');
    assert.match(eks, /Resource = \[var\.app_secret_arn, var\.db_master_secret_arn\]/);
    assert.match(read('terraform/main.tf'), /db_master_secret_arn\s*=\s*module\.rds_postgres\.db_master_secret_arn/);
    const wf = read('.github/workflows/deploy.yml');
    assert.match(wf, /for v in [^;]*\bDB_HOST\b[^;]*\bDB_MASTER_SECRET_ARN\b/);
    assert.match(wf, /s\|REPLACE_WITH_DB_HOST\|\$DB_HOST\|g[^\n]*k8s\/migrate-job\.yaml/);
  });
});

describe('M6: Redis in AWS needs TLS and a password', () => {
  it('ElastiCache encrypts traffic and storage and requires an auth token', async () => {
    const { readFileSync } = await import('node:fs');
    const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const tf = read('terraform/modules/elasticache/main.tf');
    assert.doesNotMatch(tf, /resource "aws_elasticache_cluster"/, 'a single cluster cannot have an auth token');
    assert.match(tf, /resource "aws_elasticache_replication_group" "redis"/);
    assert.match(tf, /transit_encryption_enabled\s*=\s*true/);
    assert.match(tf, /at_rest_encryption_enabled\s*=\s*true/);
    assert.match(tf, /auth_token\s*=\s*var\.auth_token/);
    const root = read('terraform/variables.tf');
    assert.match(root, /variable "redis_auth_token" \{[^}]*sensitive\s*=\s*true/s);
    assert.match(read('terraform/main.tf'), /auth_token\s*=\s*var\.redis_auth_token/);
    assert.match(read('DEPLOY.md'), /"REDIS_URL": "rediss:\/\/:<redis auth token>@/);
  });
});

describe('M7: network policies are enforced; autoscaling can scale back down', () => {
  it('the EKS network plugin enforces NetworkPolicy and the HPA scales on CPU only', async () => {
    const { readFileSync } = await import('node:fs');
    const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const eks = read('terraform/modules/eks/main.tf');
    const addon = eks.match(/resource "aws_eks_addon" "vpc_cni" \{[\s\S]*?\n\}/)?.[0] || '';
    assert.match(addon, /addon_name\s*=\s*"vpc-cni"/);
    assert.match(addon, /enableNetworkPolicy\s*=\s*"true"/);
    const hpa = read('k8s/hpa.yaml');
    assert.match(hpa, /name: cpu/);
    assert.doesNotMatch(hpa, /name: memory/, 'Node keeps its memory after load, so a memory target never scales down');
  });
});
