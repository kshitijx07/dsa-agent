variable "aws_region" {
  type        = string
  default     = "us-east-1"
  description = "AWS deployment region"
}

variable "environment" {
  type        = string
  default     = "prod"
  description = "Deployment environment (dev, staging, prod)"
}

variable "vpc_cidr" {
  type        = string
  default     = "10.0.0.0/16"
  description = "VPC CIDR block"
}

variable "github_repo" {
  type        = string
  default     = "kshitijx07/dsa-agent"
  description = "GitHub repository full path (owner/repo)"
}

variable "redis_auth_token" {
  description = "Redis password. Pass it with TF_VAR_redis_auth_token (never in a committed file), e.g. from: openssl rand -hex 32"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.redis_auth_token) >= 16 && length(var.redis_auth_token) <= 128 && can(regex("^[^@\"/ ]+$", var.redis_auth_token))
    error_message = "redis_auth_token must be 16-128 characters without @, \", / or spaces."
  }
}
