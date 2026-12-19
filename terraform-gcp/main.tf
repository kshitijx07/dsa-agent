# GCP deployment: Cloud Run (API + SPA) + Cloud SQL Postgres 16 (pgvector) + Secret Manager.
# Separate from ../terraform (AWS). See README-GCP.md for the deploy steps.

terraform {
  required_version = ">= 1.5.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
  backend "gcs" {
    bucket = "dsa-agent-tfstate-concise-forge-517712-n9"
    prefix = "dsa-agent"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

data "google_project" "this" {}

locals {
  # Whether a key was given is not itself secret (the key is); count/for_each cannot use sensitive values.
  gemini_enabled = nonsensitive(var.gemini_api_key != "")

  apis = [
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "artifactregistry.googleapis.com",
    "secretmanager.googleapis.com",
    "iam.googleapis.com",
    "aiplatform.googleapis.com",
  ]
  service_name = "dsa-agent-api"
  # Deterministic Cloud Run URL (https://SERVICE-PROJECT_NUMBER.REGION.run.app); the API needs it as CORS_ORIGINS.
  app_origin      = "https://${local.service_name}-${data.google_project.this.number}.${var.region}.run.app"
  db_name         = "dsa_intelligence"
  db_user         = "dsa_app"
  cloudsql_socket = "/cloudsql/${google_sql_database_instance.pg.connection_name}"

  # Settings shared by the API service and the jobs.
  common_env = {
    NODE_ENV             = "production"
    VECTOR_STORE_BACKEND = "pgvector"
    # Gemini through Vertex AI with the service account's identity (no key), unless use_vertex_ai = false.
    GOOGLE_GENAI_USE_VERTEXAI = var.use_vertex_ai ? "true" : "false"
    GOOGLE_CLOUD_PROJECT      = var.project_id
    GOOGLE_CLOUD_LOCATION     = var.vertex_location
    VERTEX_EMBEDDING_LOCATION = var.vertex_embedding_location
    EMBEDDING_PROVIDER        = var.use_vertex_ai || local.gemini_enabled ? "gemini" : "local-hash"
    GEMINI_MODEL              = var.llm_model
    GEMINI_FALLBACK_MODEL     = var.llm_fallback_model
    LLM_THINKING_LEVEL        = "LOW"
    LLM_MAX_RETRIES           = tostring(var.llm_max_retries)
    GEMINI_EMBEDDING_MODEL    = var.embedding_model
    EMBEDDING_DIMENSION       = "768"
    SANDBOX_MODE              = "disabled"
    AUTH_MODE                 = "required"
    CORS_ORIGINS              = local.app_origin
    TRUST_PROXY               = "1"
    DB_HOST                   = local.cloudsql_socket
    DB_NAME                   = local.db_name
    DB_USER                   = local.db_user
    DB_PASSWORD_FILE          = "/secrets/db/password"
    DB_SSL                    = "disable" # the Cloud SQL socket connection is already encrypted by the connector
    PG_POOL_MAX               = "5"
  }
}

resource "google_project_service" "apis" {
  for_each           = toset(local.apis)
  service            = each.value
  disable_on_destroy = false
}

# ---------- Container registry ----------
resource "google_artifact_registry_repository" "app" {
  location      = var.region
  repository_id = "dsa-agent"
  format        = "DOCKER"
  depends_on    = [google_project_service.apis]
}

# ---------- Secrets ----------
resource "random_password" "db" {
  length  = 32
  special = false
}

resource "random_password" "jwt" {
  length  = 48
  special = false
}

resource "google_secret_manager_secret" "db_password" {
  secret_id = "dsa-agent-db-password"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "db_password" {
  secret      = google_secret_manager_secret.db_password.id
  secret_data = random_password.db.result
}

resource "google_secret_manager_secret" "jwt" {
  secret_id = "dsa-agent-jwt-secret"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "jwt" {
  secret      = google_secret_manager_secret.jwt.id
  secret_data = random_password.jwt.result
}

resource "google_secret_manager_secret" "gemini" {
  count     = local.gemini_enabled ? 1 : 0
  secret_id = "dsa-agent-gemini-api-key"
  replication {
    auto {}
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "gemini" {
  count       = local.gemini_enabled ? 1 : 0
  secret      = google_secret_manager_secret.gemini[0].id
  secret_data = var.gemini_api_key
}

# ---------- Database ----------
resource "google_sql_database_instance" "pg" {
  name             = "dsa-agent-pg"
  database_version = "POSTGRES_16"
  region           = var.region

  settings {
    edition           = "ENTERPRISE"
    tier              = var.db_tier
    availability_type = "ZONAL"
    disk_type         = "PD_SSD"
    disk_size         = 10
    disk_autoresize   = true

    backup_configuration {
      enabled    = true
      start_time = "20:00"
    }

    ip_configuration {
      # Public IP with no authorized networks: reachable only through the Cloud SQL connector (IAM-checked).
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }
  }

  deletion_protection = false
  depends_on          = [google_project_service.apis]
}

resource "google_sql_database" "app" {
  name     = local.db_name
  instance = google_sql_database_instance.pg.name
}

resource "google_sql_user" "app" {
  name     = local.db_user
  instance = google_sql_database_instance.pg.name
  password = random_password.db.result
}

# ---------- Runtime identity ----------
resource "google_service_account" "run" {
  account_id   = "dsa-agent-run"
  display_name = "DSA agent Cloud Run runtime"
}

resource "google_project_iam_member" "run_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.run.email}"
}

resource "google_project_iam_member" "run_vertex_user" {
  count   = var.use_vertex_ai ? 1 : 0
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${google_service_account.run.email}"
}

resource "google_secret_manager_secret_iam_member" "run_access" {
  for_each = merge(
    {
      db  = google_secret_manager_secret.db_password.id
      jwt = google_secret_manager_secret.jwt.id
    },
    !local.gemini_enabled ? {} : { gemini = google_secret_manager_secret.gemini[0].id }
  )
  secret_id = each.value
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.run.email}"
}

# ---------- API service (also serves the built React SPA from dist/) ----------
resource "google_cloud_run_v2_service" "api" {
  name                 = local.service_name
  location             = var.region
  ingress              = "INGRESS_TRAFFIC_ALL"
  invoker_iam_disabled = true # public web app; avoids an allUsers IAM binding
  deletion_protection  = false

  template {
    service_account = google_service_account.run.email

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.pg.connection_name]
      }
    }

    volumes {
      name = "db-password"
      secret {
        secret = google_secret_manager_secret.db_password.secret_id
        items {
          version = "latest"
          path    = "password"
        }
      }
    }

    containers {
      image = var.image

      ports {
        container_port = 3001
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "1Gi"
        }
        cpu_idle = true
      }

      dynamic "env" {
        for_each = local.common_env
        content {
          name  = env.key
          value = env.value
        }
      }

      env {
        name = "JWT_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.jwt.secret_id
            version = "latest"
          }
        }
      }

      dynamic "env" {
        for_each = local.gemini_enabled ? [1] : []
        content {
          name = "GEMINI_API_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.gemini[0].secret_id
              version = "latest"
            }
          }
        }
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      volume_mounts {
        name       = "db-password"
        mount_path = "/secrets/db"
      }

      startup_probe {
        http_get {
          path = "/health/live"
        }
        initial_delay_seconds = 2
        period_seconds        = 5
        failure_threshold     = 12
      }

      liveness_probe {
        http_get {
          path = "/health/live"
        }
        period_seconds = 30
      }
    }
  }

  depends_on = [
    google_project_iam_member.run_sql_client,
    google_secret_manager_secret_iam_member.run_access,
    google_project_iam_member.run_vertex_user,
    google_secret_manager_secret_version.db_password,
    google_secret_manager_secret_version.jwt,
    google_secret_manager_secret_version.gemini,
    google_sql_user.app,
    google_sql_database.app,
  ]
}

# ---------- One-off jobs: schema migrations and textbook indexing ----------
resource "google_cloud_run_v2_job" "task" {
  for_each = {
    migrate = ["node", "db/migrate.js"]
    index   = ["node", "core/indexer.js"]
  }

  name                = "dsa-agent-${each.key}"
  location            = var.region
  deletion_protection = false

  template {
    task_count = 1
    template {
      service_account = google_service_account.run.email
      max_retries     = 1
      timeout         = "1200s"

      volumes {
        name = "cloudsql"
        cloud_sql_instance {
          instances = [google_sql_database_instance.pg.connection_name]
        }
      }

      volumes {
        name = "db-password"
        secret {
          secret = google_secret_manager_secret.db_password.secret_id
          items {
            version = "latest"
            path    = "password"
          }
        }
      }

      containers {
        image   = var.image
        command = each.value

        resources {
          limits = {
            cpu    = "1"
            memory = "1Gi"
          }
        }

        dynamic "env" {
          for_each = merge(local.common_env, { EMBEDDING_BATCH_DELAY_MS = "0" })
          content {
            name  = env.key
            value = env.value
          }
        }

        env {
          name = "JWT_SECRET"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.jwt.secret_id
              version = "latest"
            }
          }
        }

        dynamic "env" {
          for_each = local.gemini_enabled ? [1] : []
          content {
            name = "GEMINI_API_KEY"
            value_source {
              secret_key_ref {
                secret  = google_secret_manager_secret.gemini[0].secret_id
                version = "latest"
              }
            }
          }
        }

        volume_mounts {
          name       = "cloudsql"
          mount_path = "/cloudsql"
        }

        volume_mounts {
          name       = "db-password"
          mount_path = "/secrets/db"
        }
      }
    }
  }

  depends_on = [
    google_project_iam_member.run_sql_client,
    google_secret_manager_secret_iam_member.run_access,
    google_project_iam_member.run_vertex_user,
    google_secret_manager_secret_version.db_password,
    google_secret_manager_secret_version.jwt,
    google_secret_manager_secret_version.gemini,
    google_sql_user.app,
    google_sql_database.app,
  ]
}
