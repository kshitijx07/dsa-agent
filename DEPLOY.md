# Deploying to AWS (EKS)

The GitHub workflow `.github/workflows/deploy.yml` builds, scans and rolls out the app on every push to
`main`. Before the first run, the one-time steps below must be done by someone with AWS and
cluster-admin access. None of these steps are run by CI.

Traffic path: **CloudFront → ALB → API pods** (pod IPs registered by `k8s/target-group-binding.yaml`).

## 1. Infrastructure (Terraform)

```bash
cd terraform
# Redis password: generate once, keep it in your password manager, never commit it.
export TF_VAR_redis_auth_token="$(openssl rand -hex 32)"
terraform init
terraform plan     # read it before applying
terraform apply
terraform output   # values used in the steps below
```

Redis only accepts TLS (`rediss://`) with that password. The database password is created and
rotated by RDS itself; the app reads it from the cluster (step 2 does **not** need `DATABASE_URL`).
Right after a rotation, new database connections can fail for about 1-2 minutes until the
mounted secret updates; existing connections keep working.

## 2. Put the real app settings into AWS Secrets Manager

Terraform creates the secret `app_secret_name` with **placeholder** values. The app refuses to start
in production while `JWT_SECRET` is a placeholder. Terraform ignores later changes to the value, so
this step never gets overwritten.

1. Create a local file `app-secrets.json`, outside the repository (never commit it):

   ```json
   {
     "JWT_SECRET": "<output of: openssl rand -base64 48>",
     "GEMINI_API_KEY": "<key>",
     "REDIS_URL": "rediss://:<redis auth token>@<terraform output redis_endpoint>:6379",
     "SQS_QUEUE_URL": "<terraform output sqs_queue_url>"
   }
   ```

2. Upload it, then delete the local file:

   ```bash
   aws secretsmanager put-secret-value --secret-id <app_secret_name> --secret-string file://app-secrets.json
   rm app-secrets.json
   ```

The cluster copies every key of this secret into the Kubernetes Secret `dsa-swarm-secrets` (see
`k8s/external-secrets.yaml`). Pods read it when they start. After changing a value:

```bash
kubectl rollout restart deployment/dsa-swarm-api deployment/dsa-ingestion-worker
```

(Allow up to an hour for the copy, or run `kubectl annotate externalsecret dsa-swarm-secrets force-sync=$(date +%s) --overwrite` first.)

## 3. Cluster add-ons (once per cluster)

| Add-on | Why | Notes |
|---|---|---|
| [External Secrets Operator](https://external-secrets.io) ≥ 0.17 | Creates `dsa-swarm-secrets` | `helm install external-secrets external-secrets/external-secrets -n external-secrets --create-namespace`. Needs no AWS role of its own: it uses the `dsa-external-secrets` service account, whose IAM role (Terraform `external_secrets_role_arn`) can read only the app secret. |
| [AWS Load Balancer Controller](https://kubernetes-sigs.github.io/aws-load-balancer-controller/) | Registers pod IPs in the ALB target group | Needs its own IAM role (IRSA) with AWS's published controller policy. That role is **not** in this repository's Terraform. |
| metrics-server | Needed by `k8s/hpa.yaml` | |

## 4. Let the deploy pipeline into the cluster (once)

The GitHub Actions IAM role can only call `eks:DescribeCluster` in AWS. Inside the cluster it gets a
namespaced Role: no Secrets, no RBAC changes, nothing cluster-wide. A cluster admin applies it:

```bash
kubectl apply -f k8s/admin/deployer-rbac.yaml
eksctl create iamidentitymapping --cluster dsa-swarm-eks-<ENV> --region <REGION> \
  --arn <github_actions_role_arn> --username github-deployer --group dsa-deployers
```

To edit `aws-auth` by hand instead, see the comment at the top of `k8s/admin/deployer-rbac.yaml`, and
keep the existing node-role entry.

## 5. GitHub repository settings

| Kind | Name | Value |
|---|---|---|
| Secret | `AWS_ROLE_TO_ASSUME` | Terraform `github_actions_role_arn` |
| Secret | `CLOUDFRONT_DISTRIBUTION_ID` | Terraform `cloudfront_distribution_id` |
| Variable | `S3_STATIC_BUCKET` | Terraform `s3_bucket_name` |
| Variable | `API_TARGET_GROUP_ARN` | Terraform `api_target_group_arn` |
| Variable | `EXTERNAL_SECRETS_ROLE_ARN` | Terraform `external_secrets_role_arn` |
| Variable | `APP_SECRET_NAME` | Terraform `app_secret_name` |
| Variable | `DB_HOST` | Terraform `db_host` |
| Variable | `DB_MASTER_SECRET_ARN` | Terraform `db_master_secret_arn` |
| Variable | `APP_ORIGIN` | Terraform `app_origin` (e.g. `https://dxxxx.cloudfront.net`; the API refuses to start without it) |
| Variable | `AWS_REGION` | Optional, default `us-east-1` |
| Variable | `EKS_CLUSTER_NAME` | Optional, default `dsa-swarm-eks-prod` |

The workflow stops early with a clear message if a required one is missing.

## Proxy & sweeper settings

- `k8s/deployment.yaml` sets `TRUST_PROXY=2` (CloudFront, then the ALB), `APP_BASE_URL` to `APP_ORIGIN`, and `API_RUNS_SWEEPER=false` so API pods do not duplicate background sweeps.
- `k8s/worker-deployment.yaml` sets `WORKER_RUNS_SWEEPER=true` so the worker processes `outbox_events` (`mv_leaderboard_rankings` refresh, `plan_changed` invalidation) and expired subscriptions under a Redis leader lock.
- Optional manifests (not auto-applied by `deploy.yml`):
  - `k8s/expiry-cronjob.yaml` — singleton 5-minute CronJob running `node scripts/runExpirySweep.js` (included in Docker image).
  - `k8s/pgbouncer-deployment.yaml` — transaction-mode PgBouncer pooler for high-concurrency EKS bursts.
- Retention/archival helper: `node scripts/archiveOldLedgers.js` (safe `--dry-run` default; pass `--apply` to delete rows older than `RETENTION_DAYS`, default `180`, and refresh `mv_leaderboard_rankings` concurrently).
- All active K8s manifests use `REPLACE_WITH_AWS_REGION` (substituted from `vars.AWS_REGION` during CI deploy).

## Local docker compose: changing the database password

All services use `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` (default
`postgres`/`postgres`/`dsa_intelligence`). Postgres applies `POSTGRES_PASSWORD` **only when it first
creates the `pgvector_data` volume**. To change the password on an existing volume without losing data:

```bash
docker exec -it dsa-pgvector psql -U postgres -c "\password postgres"   # type the new password
# then set POSTGRES_PASSWORD=<new password> in .env (and DATABASE_URL for the app run outside docker)
docker compose up -d
```

Deleting the volume also resets the password, but **erases all data**.
