# GCP deployment (Cloud Run + Cloud SQL)

Project `concise-forge-517712-n9`, region `asia-south1`. State: `gs://dsa-agent-tfstate-concise-forge-517712-n9`.
Live URL: https://dsa-agent-api-113562356909.asia-south1.run.app (use this one: it is the only origin in `CORS_ORIGINS`).

| Piece | Resource |
|---|---|
| API + React SPA | Cloud Run service `dsa-agent-api` (scales 0–3) |
| Database | Cloud SQL `dsa-agent-pg`, Postgres 16 + pgvector, `db-f1-micro`, reached only through the Cloud SQL connector |
| Secrets | Secret Manager: `dsa-agent-db-password`, `dsa-agent-jwt-secret` (generated), `dsa-agent-gemini-api-key` (only when a key is given) |
| One-off jobs | Cloud Run jobs `dsa-agent-migrate` (`db/migrate.js`), `dsa-agent-index` (`core/indexer.js`) |
| Images | Artifact Registry `asia-south1-docker.pkg.dev/concise-forge-517712-n9/dsa-agent/app:<git sha>` |

Not deployed here (unlike AWS): Redis (rate limits fall back to memory per instance), the ingestion worker
(source syncs run inline), and the code sandbox (`SANDBOX_MODE=disabled`, as on AWS).

## Redeploy a new version

```bash
TAG=$(git rev-parse --short HEAD)
IMG=asia-south1-docker.pkg.dev/concise-forge-517712-n9/dsa-agent/app:$TAG
gcloud auth print-access-token | docker login -u oauth2accesstoken --password-stdin https://asia-south1-docker.pkg.dev
docker buildx build --platform linux/amd64 -t $IMG --push .

cd terraform-gcp
export GOOGLE_OAUTH_ACCESS_TOKEN=$(gcloud auth print-access-token)   # or: gcloud auth application-default login
terraform apply -var image=$IMG
gcloud run jobs execute dsa-agent-migrate --region asia-south1 --wait   # when there are new migrations
```

## AI: Gemini API keys, rotated

The keys come from `GEMINI_API_KEY` in the local `.env` (comma-separated) and are stored in Secret Manager
(`dsa-agent-gemini-api-key`). Pass them on every apply, or Terraform removes the secret:

```bash
export TF_VAR_gemini_api_key="$(grep '^GEMINI_API_KEY=' ../.env | cut -d= -f2-)"
terraform apply -var image=$IMG
```

How the app rotates them (`KeyRotator`, `classifyKeyFailure` in `ingestion/embeddings/embeddingProvider.js`):

| Situation | What happens to that key |
|---|---|
| Normal | Each call goes to the next key in turn |
| Per-minute limit (429) | Benched until the reset time Google returns (else 20 s); the retry goes to the next free key |
| Daily quota used up | Benched for 1 hour |
| Key rejected (invalid / disabled / 401 / 403) | Benched for 10 minutes |
| Model busy (503), timeout | Key stays in; the retry uses the next key and alternates to the fallback model |
| Every key benched | Gives up at once and the app answers with its rule-based fallback |

`llm_max_retries` (4) is the attempts per call, so one call can try every key.

| Variable | Default |
|---|---|
| `llm_model` | `gemini-2.5-flash` |
| `llm_fallback_model` | `gemini-3-flash-preview` (`gemini-2.0-flash` is retired) |
| `embedding_model` | `gemini-embedding-001` |

API-key calls use the Gemini API `v1beta` (`GEMINI_API_VERSION`): the preview fallback model is not on `v1`.
After changing `embedding_model`, re-embed: `gcloud run jobs execute dsa-agent-index --region asia-south1 --args=--full --wait`.

### Vertex AI instead of keys

`-var use_vertex_ai=true -var embedding_model=text-embedding-005 -var llm_model=gemini-3-flash-preview`
uses the Cloud Run service account and no key. On this project Vertex refuses Gemini text generation
("Access requires an eligible paid billing account") until billing account `011A9D-E1E1AE-DAF9B8` is upgraded.

## Tear down

```bash
terraform destroy -var image=$IMG
```
