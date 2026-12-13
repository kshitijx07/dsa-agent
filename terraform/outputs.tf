output "ecr_repository_url" {
  description = "AWS ECR Container Repository URL"
  value       = module.ecr.repository_url
}

output "s3_bucket_name" {
  description = "AWS S3 Static Asset Bucket"
  value       = module.s3.bucket_id
}

output "cloudfront_domain_name" {
  description = "AWS CloudFront Distribution Domain (Zero CORS)"
  value       = module.cloudfront_alb.cloudfront_domain_name
}

output "app_origin" {
  description = "Site origin for the APP_ORIGIN GitHub variable (becomes CORS_ORIGINS in the cluster)"
  value       = "https://${module.cloudfront_alb.cloudfront_domain_name}"
}

output "cloudfront_distribution_id" {
  description = "AWS CloudFront Distribution ID for cache invalidation"
  value       = module.cloudfront_alb.cloudfront_distribution_id
}

output "alb_dns_name" {
  description = "AWS Application Load Balancer DNS Name"
  value       = module.cloudfront_alb.alb_dns_name
}

output "api_target_group_arn" {
  description = "ALB target group for the API pods (set as GitHub variable API_TARGET_GROUP_ARN)"
  value       = module.cloudfront_alb.api_target_group_arn
}

output "external_secrets_role_arn" {
  description = "IAM role for External Secrets Operator (set as GitHub variable EXTERNAL_SECRETS_ROLE_ARN)"
  value       = module.eks.external_secrets_role_arn
}

output "db_host" {
  description = "RDS endpoint address (set as GitHub variable DB_HOST)"
  value       = module.rds_postgres.db_address
}

output "db_master_secret_arn" {
  description = "RDS-managed master password secret (set as GitHub variable DB_MASTER_SECRET_ARN)"
  value       = module.rds_postgres.db_master_secret_arn
}

output "app_secret_name" {
  description = "Secrets Manager secret holding the app settings (set as GitHub variable APP_SECRET_NAME)"
  value       = module.secrets.secret_name
}

output "eks_cluster_name" {
  description = "Amazon EKS Cluster Name"
  value       = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  description = "Amazon EKS Cluster Control Plane Endpoint"
  value       = module.eks.cluster_endpoint
}

output "redis_endpoint" {
  description = "Amazon ElastiCache Redis Cluster Endpoint"
  value       = module.elasticache.redis_endpoint
}

output "sqs_queue_url" {
  description = "Amazon SQS Queue URL"
  value       = module.sqs.queue_url
}

output "signer_profile_name" {
  description = "AWS Signer Container Signing Profile Name"
  value       = module.signer.signing_profile_name
}

output "github_actions_role_arn" {
  description = "AWS IAM OIDC Role ARN for GitHub Actions"
  value       = module.iam_oidc.github_actions_role_arn
}

output "rds_postgres_endpoint" {
  description = "Amazon RDS PostgreSQL 16 (pgvector) Endpoint"
  value       = module.rds_postgres.db_endpoint
}

output "rds_postgres_secret_arn" {
  description = "AWS Secrets Manager ARN for RDS PostgreSQL Master Credentials"
  value       = module.rds_postgres.db_master_secret_arn
}
