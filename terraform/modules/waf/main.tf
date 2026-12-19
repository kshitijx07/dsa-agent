resource "aws_wafv2_web_acl" "cloudfront_waf" {
  name        = "dsa-swarm-waf-${var.environment}"
  description = "AWS WAFv2 Layer 7 protection and rate limiting for CloudFront"
  scope       = "CLOUDFRONT"

  default_action {
    allow {}
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "dsaSwarmWafMetric"
    sampled_requests_enabled   = true
  }

  # Rule 1: OWASP Core Rule Set
  rule {
    name     = "AWS-AWSManagedRulesCommonRuleSet"
    priority = 1

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "AWSManagedRulesCommonRuleSetMetric"
      sampled_requests_enabled   = true
    }
  }

  # Rule 2: IP Rate Limiting (1500 req / 5 min per IP — accommodates SPA assets + Elite API tier)
  rule {
    name     = "IPRateLimitingRule"
    priority = 2

    action {
      block {}
    }

    statement {
      rate_based_statement {
        limit              = 1500
        aggregate_key_type = "IP"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "IPRateLimitingRuleMetric"
      sampled_requests_enabled   = true
    }
  }
}

output "web_acl_arn" {
  value = aws_wafv2_web_acl.cloudfront_waf.arn
}

variable "environment" { type = string }
