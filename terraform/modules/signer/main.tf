resource "aws_kms_key" "signer_key" {
  description             = "KMS Key for AWS Signer Container Signature Attestation"
  deletion_window_in_days = 7
  enable_key_rotation     = true
}

resource "aws_signer_signing_profile" "container_signer" {
  platform_id = "Notation-OCI-SHA384-ECDSA"
  name        = "dsa_container_signer_${var.environment}"

  signature_validity_period {
    value = 365
    type  = "DAYS"
  }
}

output "signing_profile_arn" {
  value = aws_signer_signing_profile.container_signer.arn
}

output "signing_profile_name" {
  value = aws_signer_signing_profile.container_signer.name
}

variable "environment" { type = string }
