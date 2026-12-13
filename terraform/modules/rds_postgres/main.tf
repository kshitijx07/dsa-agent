resource "aws_db_subnet_group" "postgres" {
  name       = "dsa-postgres-subnet-${var.environment}"
  subnet_ids = var.private_subnet_ids

  tags = {
    Name = "dsa-postgres-subnet-${var.environment}"
  }
}

resource "aws_security_group" "postgres" {
  name        = "dsa-postgres-sg-${var.environment}"
  description = "Allow PostgreSQL traffic strictly from VPC private/EKS CIDR"
  vpc_id      = var.vpc_id

  ingress {
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = var.allowed_cidr_blocks
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "dsa-postgres-sg-${var.environment}"
  }
}

resource "aws_db_parameter_group" "pgvector" {
  name   = "dsa-pg16-pgvector-${var.environment}"
  family = "postgres16"

  parameter {
    name  = "shared_preload_libraries"
    value = "pg_stat_statements"
  }
}

resource "aws_db_instance" "postgres" {
  identifier                  = "dsa-pgvector-${var.environment}"
  engine                      = "postgres"
  engine_version              = "16.4"
  instance_class              = var.instance_class
  allocated_storage           = 20
  max_allocated_storage       = 100
  storage_type                = "gp3"
  storage_encrypted           = true
  db_name                     = "dsa_intelligence"
  username                    = var.db_username
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.postgres.name
  vpc_security_group_ids      = [aws_security_group.postgres.id]
  parameter_group_name        = aws_db_parameter_group.pgvector.name
  publicly_accessible         = false
  multi_az                    = var.environment == "prod"
  backup_retention_period     = 7
  deletion_protection         = var.environment == "prod"
  skip_final_snapshot         = var.environment != "prod"
  final_snapshot_identifier   = "dsa-pgvector-${var.environment}-final"

  tags = {
    Name = "dsa-pgvector-${var.environment}"
  }
}

output "db_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "db_address" {
  value = aws_db_instance.postgres.address
}

output "db_master_secret_arn" {
  value = aws_db_instance.postgres.master_user_secret[0].secret_arn
}

variable "environment" { type = string }
variable "vpc_id" { type = string }
variable "vpc_cidr" { type = string }
variable "private_subnet_ids" { type = list(string) }
variable "allowed_cidr_blocks" {
  type    = list(string)
  default = ["10.0.10.0/24", "10.0.11.0/24"]
}
variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}
variable "db_username" {
  type    = string
  default = "postgres"
}
