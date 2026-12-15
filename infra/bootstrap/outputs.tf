output "state_bucket" {
  description = "The S3 bucket holding both roots' state. Pass it to `terraform init -backend-config=\"bucket=...\"`."
  value       = aws_s3_bucket.state.bucket
}

output "plan_role_name" {
  description = "The read-only role GitHub Actions assumes to plan infra/aws."
  value       = aws_iam_role.infra_plan.name
}

output "apply_role_name" {
  description = "The role GitHub Actions assumes, in the infra environment, to apply infra/aws."
  value       = aws_iam_role.infra_apply.name
}
