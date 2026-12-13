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

// Small helpers for the multi-document Kubernetes YAML files (plain text, no YAML library needed).
function k8sDocs(rel) {
  return read(rel).split(/^---$/m).map((d) => d.trim()).filter(Boolean);
}
const field = (doc, re) => (doc.match(re) || [])[1];

describe('Fix 5.2: the load balancer can reach the API pods', () => {
  it('a TargetGroupBinding registers the API service with the ALB target group', () => {
    const [svc] = k8sDocs('k8s/service.yaml');
    const svcName = field(svc, /^\s{2}name:\s*(\S+)/m);
    const svcPort = field(svc, /-\s*port:\s*(\d+)/);
    const tgb = k8sDocs('k8s/target-group-binding.yaml').find((d) => /^kind:\s*TargetGroupBinding/m.test(d));
    assert.ok(tgb, 'k8s/target-group-binding.yaml defines a TargetGroupBinding');
    assert.equal(field(tgb, /serviceRef:\s*\n\s+name:\s*(\S+)/), svcName, 'points at the API service');
    assert.equal(field(tgb, /serviceRef:[\s\S]*?port:\s*(\d+)/), svcPort, 'uses the service port');
    assert.equal(field(tgb, /targetType:\s*(\S+)/), 'ip', 'matches the Terraform target group (target_type = "ip")');
    assert.match(read('terraform/modules/cloudfront_alb/main.tf'), /target_type\s*=\s*"ip"/);
  });

  it('Terraform lets the ALB security group reach the pods on port 3001 only', () => {
    const main = read('terraform/main.tf');
    const rule = main.match(/resource\s+"aws_vpc_security_group_ingress_rule"\s+"alb_to_pods"\s*\{[\s\S]*?\n\}/);
    assert.ok(rule, 'terraform/main.tf has an alb_to_pods ingress rule');
    assert.match(rule[0], /security_group_id\s*=\s*module\.eks\.cluster_security_group_id/);
    assert.match(rule[0], /referenced_security_group_id\s*=\s*module\.cloudfront_alb\.alb_security_group_id/);
    assert.match(rule[0], /from_port\s*=\s*3001/);
    assert.match(rule[0], /to_port\s*=\s*3001/);
    assert.match(read('terraform/modules/eks/main.tf'), /output\s+"cluster_security_group_id"/);
    assert.match(read('terraform/modules/cloudfront_alb/main.tf'), /output\s+"alb_security_group_id"/);
    assert.match(read('terraform/modules/cloudfront_alb/main.tf'), /output\s+"api_target_group_arn"/);
    assert.match(read('terraform/outputs.tf'), /output\s+"api_target_group_arn"/);
  });

  it('pods trust exactly the two proxies in front of them (CloudFront and the ALB)', () => {
    const api = read('k8s/deployment.yaml');
    assert.match(api, /name:\s*TRUST_PROXY\s*\n\s*value:\s*"2"/);
  });

  it('the deploy applies the binding with the real target group ARN', () => {
    const deploy = read('.github/workflows/deploy.yml');
    assert.match(deploy, /REPLACE_WITH_API_TARGET_GROUP_ARN\|\$API_TARGET_GROUP_ARN\|g" k8s\/target-group-binding\.yaml \| kubectl apply -f -/);
    assert.match(deploy, /API_TARGET_GROUP_ARN:\s*\$\{\{\s*vars\.API_TARGET_GROUP_ARN\s*\}\}/);
  });
});
