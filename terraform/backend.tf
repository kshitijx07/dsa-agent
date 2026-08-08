# S3 Backend configuration for remote state management with DynamoDB locking
# Note: Bucket & DynamoDB table must be created once via CLI before enabling backend block.
terraform {
  backend "s3" {
    bucket         = "dsa-tf-state-293693563278"
    key            = "dsa-agent/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "dsa-tf-locks"
    encrypt        = true
  }
}
