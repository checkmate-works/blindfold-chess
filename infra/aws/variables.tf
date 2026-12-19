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

variable "text_check_region" {
  description = "The region the text-check guardrail lives in and the app calls ApplyGuardrail in. Vercel's TEXT_CHECK_AWS_REGION must be set to the same value."
  type        = string
  default     = "us-east-1"
}

# A guardrail profile belongs to a geography: us.guardrail.v1:0 serves source
# regions in the United States only. Changing text_check_region to a region
# outside it needs the matching profile here.
variable "text_check_guardrail_profile" {
  description = "The system-defined guardrail profile the text-check guardrail uses for cross-Region inference, which the Standard tier requires."
  type        = string
  default     = "us.guardrail.v1:0"
}

variable "text_check_daily_budget_usd" {
  description = "The daily cost budget for Amazon Bedrock in US dollars, as a decimal string."
  type        = string
  default     = "1"

  validation {
    condition     = can(regex("^[0-9]+(\\.[0-9]+)?$", var.text_check_daily_budget_usd))
    error_message = "text_check_daily_budget_usd must be a decimal number such as \"1\" or \"1.5\"."
  }
}

variable "avatar_check_monthly_budget_usd" {
  description = "The monthly cost budget for Amazon Rekognition (avatar checks) in US dollars, as a decimal string."
  type        = string
  default     = "10"

  validation {
    condition     = can(regex("^[0-9]+(\\.[0-9]+)?$", var.avatar_check_monthly_budget_usd))
    error_message = "avatar_check_monthly_budget_usd must be a decimal number such as \"10\" or \"12.5\"."
  }
}

variable "text_check_monthly_budget_usd" {
  description = "The monthly cost budget for Amazon Bedrock (text checks) in US dollars, as a decimal string."
  type        = string
  default     = "10"

  validation {
    condition     = can(regex("^[0-9]+(\\.[0-9]+)?$", var.text_check_monthly_budget_usd))
    error_message = "text_check_monthly_budget_usd must be a decimal number such as \"10\" or \"12.5\"."
  }
}

# The sum of the two service budgets above: the account budget is the net for
# spend outside them, and set lower it would alert whenever one service alone
# neared its own limit.
variable "budget_monthly_usd" {
  description = "The account's monthly cost budget in US dollars, as a decimal string."
  type        = string
  default     = "20"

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
