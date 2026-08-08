resource "aws_iam_openid_connect_provider" "github" {
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d982fb3753a30309109d37a557ae56c02", "1c58a2a851ce2c7927418037f075e7695a2099f6"]
}

resource "aws_iam_role" "github_actions" {
  name = "dsa-github-actions-role-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRoleWithWebIdentity"
        Effect = "Allow"
        Principal = {
          Federated = aws_iam_openid_connect_provider.github.arn
        }
        Condition = {
          StringLike = {
            "token.actions.githubusercontent.com:sub" = "repo:kshitijx07/dsa-agent:*"
          }
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "administrator_access" {
  role       = aws_iam_role.github_actions.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}

output "github_actions_role_arn" {
  value = aws_iam_role.github_actions.arn
}

variable "environment" { type = string }
variable "github_repo_full" { type = string }
