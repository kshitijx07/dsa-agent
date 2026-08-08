resource "aws_s3_bucket" "static_app" {
  bucket = "dsa-swarm-static-${var.environment}-293693563278"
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

resource "aws_s3_bucket_policy" "cloudfront_read" {
  bucket = aws_s3_bucket.static_app.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AllowCloudFrontServicePrincipalReadOnly"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${aws_s3_bucket.static_app.arn}/*"
      }
    ]
  })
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
