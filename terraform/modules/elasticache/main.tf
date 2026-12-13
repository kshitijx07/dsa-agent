resource "aws_elasticache_subnet_group" "redis" {
  name       = "dsa-redis-subnet-${var.environment}"
  subnet_ids = var.private_subnet_ids
}

resource "aws_security_group" "redis" {
  name        = "dsa-redis-sg-${var.environment}"
  description = "Redis traffic strictly from VPC private subnets"
  vpc_id      = var.vpc_id

  ingress {
    from_port   = 6379
    to_port     = 6379
    protocol    = "tcp"
    cidr_blocks = var.allowed_cidr_blocks
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# A replication group (one node) because only it supports a password (auth_token). Traffic must use TLS
# (rediss://) and data is encrypted at rest. Replacing the old single-node cluster empties the cache once.
resource "aws_elasticache_replication_group" "redis" {
  replication_group_id       = "dsa-redis-${var.environment}"
  description                = "DSA swarm cache, rate limits and semantic cache"
  engine                     = "redis"
  engine_version             = "7.1"
  node_type                  = var.node_type
  num_cache_clusters         = 1
  parameter_group_name       = "default.redis7"
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.redis.name
  security_group_ids         = [aws_security_group.redis.id]
  transit_encryption_enabled = true
  at_rest_encryption_enabled = true
  auth_token                 = var.auth_token
}

output "redis_endpoint" {
  value = aws_elasticache_replication_group.redis.primary_endpoint_address
}

variable "environment" { type = string }
variable "vpc_id" { type = string }
variable "auth_token" {
  description = "Redis password (16-128 printable characters, no @, \" or /)"
  type        = string
  sensitive   = true
}
variable "private_subnet_ids" { type = list(string) }
variable "node_type" {
  type    = string
  default = "cache.t4g.micro"
}
variable "allowed_cidr_blocks" {
  type    = list(string)
  default = ["10.0.10.0/24", "10.0.11.0/24"]
}
