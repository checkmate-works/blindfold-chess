variable "vercel_team_slug" {
  description = "The Vercel team slug, which names the team's OIDC issuer (https://oidc.vercel.com/<slug>) and appears in its tokens' aud and sub."
  type        = string
  default     = "k0kishimas-projects"
}

variable "vercel_project_name" {
  description = "The Vercel project whose Production deployments may assume the avatar-check role."
  type        = string
  default     = "blindfold-chess"
}

variable "rekognition_region" {
  description = "The only region the avatar-check role may call Rekognition in. Vercel's AVATAR_CHECK_AWS_REGION must be set to the same value."
  type        = string
  default     = "us-east-1"
}

variable "budget_monthly_usd" {
  description = "The account's monthly cost budget in US dollars, as a decimal string."
  type        = string
  default     = "10"

  validation {
    condition     = can(regex("^[0-9]+(\\.[0-9]+)?$", var.budget_monthly_usd))
    error_message = "budget_monthly_usd must be a decimal number such as \"10\" or \"12.5\"."
  }
}

# No default: the address must not appear in this public repository. CI passes
# it as TF_VAR_budget_alert_email from the INFRA_BUDGET_ALERT_EMAIL secret.
variable "budget_alert_email" {
  description = "The e-mail address AWS Budgets notifies."
  type        = string
  sensitive   = true
}
