resource "aws_secretsmanager_secret" "api_keys" {
  name                    = "dsa-swarm-secrets-${var.environment}"
  recovery_window_in_days = var.environment == "prod" ? 30 : 0
}

resource "aws_secretsmanager_secret_version" "api_keys_val" {
  secret_id = aws_secretsmanager_secret.api_keys.id
  secret_string = jsonencode({
    DATABASE_URL        = "REPLACE_VIA_CONSOLE_OR_CI"
    JWT_SECRET          = "REPLACE_WITH_STRONG_RANDOM_SECRET"
    GEMINI_API_KEY      = "REPLACE_VIA_CONSOLE_OR_CI"
    REDIS_URL           = "REPLACE_IF_ELASTICACHE_ENABLED"
    SQS_QUEUE_URL       = "REPLACE_IF_SQS_ENABLED"
    PINECONE_API_KEY    = ""
    PINECONE_INDEX_NAME = "kshitij"
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

output "secret_name" {
  value = aws_secretsmanager_secret.api_keys.name
}

output "secret_arn" {
  value = aws_secretsmanager_secret.api_keys.arn
}

variable "environment" { type = string }
