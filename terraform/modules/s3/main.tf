data "aws_caller_identity" "current" {}

resource "aws_s3_bucket" "static_app" {
  bucket = "dsa-swarm-static-${var.environment}-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket_public_access_block" "block" {
  bucket = aws_s3_bucket.static_app.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "versioning" {
  bucket = aws_s3_bucket.static_app.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "sse" {
  bucket = aws_s3_bucket.static_app.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

output "bucket_id" {
  value = aws_s3_bucket.static_app.id
}

output "bucket_arn" {
  value = aws_s3_bucket.static_app.arn
}

output "bucket_regional_domain_name" {
  value = aws_s3_bucket.static_app.bucket_regional_domain_name
}

variable "environment" { type = string }
