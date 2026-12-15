# A cost budget for the whole AWS account, not for Rekognition alone. In an
# account used only for this project, the account total catches every source
# of spend, including a misused role or a resource created by hand, which a
# per-service filter would miss.
#
# The app caps avatar checks itself at 1,000 a day (AVATAR_CHECK_DAILY_BUDGET
# in apps/web/src/lib/users/avatar-check.ts), which is at most about $30 a
# month. The limit here is well under that so that the e-mails arrive
# before that cap is reached: actual spend at 50% and at 100%, and a forecast
# of 100% for the month.
resource "aws_budgets_budget" "monthly" {
  name         = "blindfold-chess-monthly"
  budget_type  = "COST"
  limit_amount = var.budget_monthly_usd
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 50
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_alert_email]
  }
}
