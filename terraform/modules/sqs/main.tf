resource "aws_sqs_queue" "dlq" {
  name                        = "dsa-swarm-dlq-${var.environment}.fifo"
  fifo_queue                  = true
  content_based_deduplication = true
  sqs_managed_sse_enabled     = true
}

resource "aws_sqs_queue" "swarm_queue" {
  name                        = "dsa-swarm-queue-${var.environment}.fifo"
  fifo_queue                  = true
  content_based_deduplication = true
  visibility_timeout_seconds  = 300
  message_retention_seconds   = 86400
  sqs_managed_sse_enabled     = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq.arn
    maxReceiveCount     = 5
  })
}

output "queue_url" {
  value = aws_sqs_queue.swarm_queue.id
}

output "queue_arn" {
  value = aws_sqs_queue.swarm_queue.arn
}

variable "environment" { type = string }
