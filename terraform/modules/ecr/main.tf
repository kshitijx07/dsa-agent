resource "aws_ecr_repository" "app" {
  name                 = "dsa-swarm-app"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "KMS"
  }

  tags = {
    Name = "dsa-swarm-ecr-${var.environment}"
  }
}

output "repository_url" {
  value = aws_ecr_repository.app.repository_url
}

variable "environment" { type = string }
