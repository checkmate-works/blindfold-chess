output "avatar_check_role_arn" {
  description = "Set Vercel's AVATAR_CHECK_AWS_ROLE_ARN (Production only) to this value."
  value       = aws_iam_role.avatar_check.arn
}
