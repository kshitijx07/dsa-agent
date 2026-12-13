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

const K8S_FILES = ['deployment.yaml', 'worker-deployment.yaml', 'migrate-job.yaml', 'service.yaml', 'hpa.yaml',
  'network-policy.yaml', 'target-group-binding.yaml', 'external-secrets.yaml'].map((f) => `k8s/${f}`);
const tfBlock = (src, type, name) => (src.match(new RegExp(`resource\\s+"${type}"\\s+"${name}"\\s*\\{[\\s\\S]*?\\n\\}`)) || [])[0];

describe('Fix 5.1: dsa-swarm-secrets is created from AWS Secrets Manager, with no values in git', () => {
  it('every Kubernetes secret the pods use is produced by an ExternalSecret', () => {
    const docs = K8S_FILES.flatMap(k8sDocs);
    const targets = docs.filter((d) => /^kind:\s*ExternalSecret/m.test(d)).map((d) => field(d, /target:\s*\n\s+name:\s*(\S+)/));
    const used = new Set(docs.flatMap((d) => [...d.matchAll(/secret(?:Ref|KeyRef):\s*\n\s+name:\s*(\S+)/g)].map((m) => m[1])));
    assert.ok(used.has('dsa-swarm-secrets'));
    for (const name of used) assert.ok(targets.includes(name), `${name} is synced by an ExternalSecret`);
  });

  it('no Kubernetes Secret with values is committed', () => {
    for (const f of K8S_FILES) {
      for (const d of k8sDocs(f)) assert.doesNotMatch(d, /^kind:\s*Secret\s*$/m, `${f} must not contain a Secret`);
    }
  });

  it('the sync uses its own service account; that role can read only the app secret and the RDS password secret', () => {
    const docs = k8sDocs('k8s/external-secrets.yaml');
    const sa = docs.find((d) => /^kind:\s*ServiceAccount/m.test(d));
    const saName = field(sa, /^\s{2}name:\s*(\S+)/m);
    assert.match(sa, /eks\.amazonaws\.com\/role-arn:\s*REPLACE_WITH_EXTERNAL_SECRETS_ROLE_ARN/);
    const store = docs.find((d) => /^kind:\s*SecretStore/m.test(d));
    assert.equal(field(store, /serviceAccountRef:\s*\n\s+name:\s*(\S+)/), saName, 'SecretStore authenticates as that service account');
    const es = docs.find((d) => /^kind:\s*ExternalSecret/m.test(d));
    assert.match(es, /extract:\s*\n\s+key:\s*REPLACE_WITH_APP_SECRET_NAME/);

    const eks = read('terraform/modules/eks/main.tf');
    const role = tfBlock(eks, 'aws_iam_role', 'external_secrets');
    assert.ok(role, 'eks module defines an external_secrets IAM role');
    assert.ok(role.includes(`system:serviceaccount:\${var.app_namespace}:${saName}`), 'trust is limited to that service account');
    const pol = tfBlock(eks, 'aws_iam_role_policy', 'external_secrets_read_app_secret');
    // Exactly these two secrets (6.7 M5 added the RDS-managed password secret), nothing else.
    assert.match(pol, /Resource\s*=\s*\[var\.app_secret_arn, var\.db_master_secret_arn\]/);
    assert.doesNotMatch(pol, /Resource\s*=\s*"\*"/);
  });

  it('the node role (shared by every pod) no longer reads Secrets Manager', () => {
    const node = tfBlock(read('terraform/modules/eks/main.tf'), 'aws_iam_role_policy', 'worker_runtime_sqs_secrets');
    assert.doesNotMatch(node, /secretsmanager:/);
  });

  it('the deploy syncs the secret before running migrations', () => {
    const deploy = read('.github/workflows/deploy.yml');
    const sync = deploy.indexOf('k8s/external-secrets.yaml | kubectl apply -f -');
    const wait = deploy.indexOf('kubectl wait --for=condition=Ready externalsecret/dsa-swarm-secrets');
    const migrate = deploy.indexOf('k8s/migrate-job.yaml');
    assert.ok(sync > 0 && wait > sync && migrate > wait, 'apply ExternalSecret, wait until Ready, then migrate');
    for (const v of ['EXTERNAL_SECRETS_ROLE_ARN', 'APP_SECRET_NAME']) {
      assert.match(deploy, new RegExp(`${v}:\\s*\\$\\{\\{\\s*vars\\.${v}\\s*\\}\\}`), `${v} comes from a GitHub variable`);
    }
    assert.match(read('terraform/outputs.tf'), /output\s+"external_secrets_role_arn"/);
    assert.match(read('terraform/outputs.tf'), /output\s+"app_secret_name"/);
  });
});

// The deploy step's shell script, with `\` line continuations joined.
function deployScript() {
  return read('.github/workflows/deploy.yml').replace(/\\\n\s*/g, ' ');
}

describe('Fix 5.3: the GitHub deploy role has only what the deploy needs', () => {
  it('CloudFront invalidation is limited to the one distribution', () => {
    const oidc = read('terraform/modules/iam_oidc/main.tf');
    assert.doesNotMatch(oidc, /distribution\/\*/);
    assert.match(oidc, /distribution\/\$\{var\.cloudfront_distribution_id\}/);
    assert.match(read('terraform/main.tf'), /cloudfront_distribution_id\s*=\s*module\.cloudfront_alb\.cloudfront_distribution_id/);
  });

  it('inside the cluster the deployer gets a namespaced Role: no Secrets, no wildcards, no RBAC', () => {
    const docs = k8sDocs('k8s/admin/deployer-rbac.yaml');
    const role = docs.find((d) => /^kind:\s*Role\s*$/m.test(d));
    const binding = docs.find((d) => /^kind:\s*RoleBinding\s*$/m.test(d));
    assert.ok(role && binding, 'a Role and a RoleBinding (not cluster-wide)');
    assert.ok(!docs.some((d) => /^kind:\s*Cluster/m.test(d)), 'no ClusterRole/ClusterRoleBinding');
    assert.doesNotMatch(role, /"\*"|'\*'|\[\s*\*\s*\]/, 'no wildcard verbs or resources');
    assert.doesNotMatch(role, /resources:[^\n]*\bsecrets\b/, 'cannot read Secrets');
    const rules = role.slice(role.indexOf('rules:'));
    assert.doesNotMatch(rules, /rbac\.authorization\.k8s\.io/, 'cannot grant itself more rights');
    assert.match(binding, /kind:\s*Group\s*\n\s*name:\s*dsa-deployers/);
    // Every kind the deploy applies is covered by the Role.
    const resourceFor = { Deployment: 'deployments', Job: 'jobs', Service: 'services', HorizontalPodAutoscaler: 'horizontalpodautoscalers',
      NetworkPolicy: 'networkpolicies', TargetGroupBinding: 'targetgroupbindings', ServiceAccount: 'serviceaccounts',
      SecretStore: 'secretstores', ExternalSecret: 'externalsecrets' };
    for (const kind of new Set(K8S_FILES.flatMap(k8sDocs).map((d) => field(d, /^kind:\s*(\S+)/m)))) {
      assert.ok(resourceFor[kind], `known kind ${kind}`);
      assert.match(role, new RegExp(`\\b${resourceFor[kind]}\\b`), `Role covers ${kind}`);
    }
  });

  it('the aws-auth entry mapping the GitHub role to that group is written down', () => {
    const rbac = read('k8s/admin/deployer-rbac.yaml');
    assert.match(rbac, /eksctl create iamidentitymapping[^\n]*--group dsa-deployers/);
    assert.match(rbac, /rolearn:\s*arn:aws:iam::<ACCOUNT_ID>:role\/dsa-github-actions-role-<ENV>/);
    assert.doesNotMatch(deployScript(), /k8s\/admin\//, 'the pipeline never applies its own permissions');
  });

  it('the deploy applies every manifest, and never one with an unreplaced placeholder', () => {
    const script = deployScript();
    for (const f of K8S_FILES) {
      const placeholders = [...new Set(read(f).match(/REPLACE_WITH_[A-Z_]+/g) || [])];
      const line = script.split('\n').find((l) => l.includes(f) && /kubectl apply/.test(l));
      assert.ok(line, `${f} is applied by the deploy`);
      for (const p of placeholders) assert.ok(line.includes(`s|${p}|`), `${f}: ${p} is replaced before kubectl apply`);
    }
    assert.doesNotMatch(script, /kubectl set image/, 'image is set in the manifest, not patched afterwards');
  });
});

describe('CI fixes found after the first push', () => {
  it('the Trivy scan action is pinned to a full commit SHA (the old 0.28.0 tag no longer exists)', () => {
    const uses = read('.github/workflows/deploy.yml').match(/uses:\s*aquasecurity\/trivy-action@(\S+)/);
    assert.ok(uses, 'Trivy scan step exists');
    assert.match(uses[1], /^[0-9a-f]{40}$/, 'pinned to an immutable commit');
  });

  it('the Terraform lock file has provider checksums for Linux CI as well as Windows', () => {
    const lock = read('terraform/.terraform.lock.hcl');
    assert.ok((lock.match(/"h1:/g) || []).length >= 3, 'h1 checksums for several platforms (CI uses -lockfile=readonly)');
  });
});
