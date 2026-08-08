resource "aws_secretsmanager_secret" "api_keys" {
  name                    = "dsa-swarm-secrets-${var.environment}"
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "api_keys_val" {
  secret_id     = aws_secretsmanager_secret.api_keys.id
  secret_string = jsonencode({
    GEMINI_API_KEY      = "PLACEHOLDER_GEMINI_KEY"
    PINECONE_API_KEY    = "PLACEHOLDER_PINECONE_KEY"
    PINECONE_INDEX_NAME = "kshitij"
  })
}

output "secret_arn" {
  value = aws_secretsmanager_secret.api_keys.arn
}

variable "environment" { type = string }
