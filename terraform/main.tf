terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = {
      Environment = var.environment
      Project     = "dsa-multi-agent-swarm"
      ManagedBy   = "Terraform"
    }
  }
}

# 1. AWS VPC & Networking
module "vpc" {
  source      = "./modules/vpc"
  environment = var.environment
  aws_region  = var.aws_region
  vpc_cidr    = var.vpc_cidr
}

# 2. Amazon ECR Repository
module "ecr" {
  source      = "./modules/ecr"
  environment = var.environment
}

# 3. Amazon EKS Cluster
module "eks" {
  source             = "./modules/eks"
  environment        = var.environment
  vpc_id             = module.vpc.vpc_id
  private_subnet_ids = module.vpc.private_subnet_ids
  sqs_queue_arn      = module.sqs.queue_arn
  app_secret_arn     = module.secrets.secret_arn

  db_master_secret_arn = module.rds_postgres.db_master_secret_arn
}

# 4. Amazon S3 Static Asset Bucket
module "s3" {
  source      = "./modules/s3"
  environment = var.environment
}

# 5. AWS WAFv2 WebACL
module "waf" {
  source      = "./modules/waf"
  environment = var.environment
}

# 6. AWS CloudFront & Application Load Balancer (Zero CORS)
module "cloudfront_alb" {
  source            = "./modules/cloudfront_alb"
  environment       = var.environment
  s3_bucket_id      = module.s3.bucket_id
  s3_bucket_domain  = module.s3.bucket_regional_domain_name
  s3_bucket_arn     = module.s3.bucket_arn
  waf_web_acl_arn   = module.waf.web_acl_arn
  vpc_id            = module.vpc.vpc_id
  vpc_cidr          = var.vpc_cidr
  public_subnet_ids = module.vpc.public_subnet_ids
}

# 6b. Let the ALB reach the API pods (pod-IP targets registered by the TargetGroupBinding in k8s/).
# The ALB security group already allows egress to the VPC on 3001; this is the matching ingress on the cluster side.
resource "aws_vpc_security_group_ingress_rule" "alb_to_pods" {
  security_group_id            = module.eks.cluster_security_group_id
  referenced_security_group_id = module.cloudfront_alb.alb_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 3001
  to_port                      = 3001
  description                  = "ALB to API pods"
}

# 7. Amazon ElastiCache for Redis
module "elasticache" {
  source             = "./modules/elasticache"
  environment        = var.environment
  vpc_id             = module.vpc.vpc_id
  private_subnet_ids = module.vpc.private_subnet_ids
  auth_token         = var.redis_auth_token
}

# 8. Amazon SQS Queue
module "sqs" {
  source      = "./modules/sqs"
  environment = var.environment
}

# 9. AWS Signer & KMS
module "signer" {
  source      = "./modules/signer"
  environment = var.environment
}

# 10. AWS Secrets Manager
module "secrets" {
  source      = "./modules/secrets"
  environment = var.environment
}

# 11. AWS IAM OIDC for GitHub Actions
module "iam_oidc" {
  source           = "./modules/iam_oidc"
  environment      = var.environment
  aws_region       = var.aws_region
  github_repo_full = var.github_repo

  cloudfront_distribution_id = module.cloudfront_alb.cloudfront_distribution_id
}

# 12. Amazon RDS PostgreSQL 16 (pgvector-compatible)
module "rds_postgres" {
  source             = "./modules/rds_postgres"
  environment        = var.environment
  vpc_id             = module.vpc.vpc_id
  vpc_cidr           = var.vpc_cidr
  private_subnet_ids = module.vpc.private_subnet_ids
}
