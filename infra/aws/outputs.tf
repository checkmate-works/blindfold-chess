output "avatar_check_role_arn" {
  description = "Set Vercel's AVATAR_CHECK_AWS_ROLE_ARN (Production only) to this value."
  value       = aws_iam_role.avatar_check.arn
}

output "text_check_role_arn" {
  description = "Set Vercel's TEXT_CHECK_AWS_ROLE_ARN (Production only) to this value."
  value       = aws_iam_role.text_check.arn
}

output "text_check_guardrail_id" {
  description = "Set Vercel's TEXT_CHECK_GUARDRAIL_ID (Production only) to this value."
  value       = aws_bedrock_guardrail.text_check.guardrail_id
}

output "text_check_guardrail_version" {
  description = "Set Vercel's TEXT_CHECK_GUARDRAIL_VERSION (Production only) to this value. A change to the guardrail publishes a new version, and the variable must then be moved to it."
  value       = aws_bedrock_guardrail_version.text_check.version
}
