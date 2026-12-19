# Cost budgets. None of them stops anything: AWS Budgets aggregates cost hours
# late and only e-mails. What stops spending is the app, which caps each of its
# paid calls itself, per day:
#
# - avatar checks at 1,000 a day (AVATAR_CHECK_DAILY_BUDGET in
#   apps/web/src/lib/users/avatar-check.ts), at most about $30 a month;
# - text checks at 6,666 Guardrails text units a day
#   (TEXT_CHECK_DAILY_BUDGET_UNITS in the web app's text-check module), under
#   $1 a day at $0.15 per 1,000 units, so at most about $30 a month.
#
# Each paid service has its own monthly budget, so an alert says which check
# is spending, and the limits are well under those caps so that the e-mails
# arrive before the caps are reached. The account budget is the sum of the two
# service budgets and is the net for everything else.

# The budget for the whole AWS account, not for one service. In an account
# used only for this project, the account total catches every source of
# spend, including a misused role or a resource created by hand, which the
# per-service budgets below would miss. Alerts at actual 50% and 100%, and a
# forecast of 100% for the month.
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

# A monthly cost budget for each paid service the app calls: Amazon
# Rekognition for avatar checks and Amazon Bedrock (including Guardrails) for
# text checks. The filter values are the Cost Explorer "Service" dimension
# values under which each is billed. Same alerts as the account budget.
locals {
  service_monthly_budgets = {
    rekognition = {
      name    = "blindfold-chess-rekognition-monthly"
      service = "Amazon Rekognition"
      limit   = var.avatar_check_monthly_budget_usd
    }
    bedrock = {
      name    = "blindfold-chess-bedrock-monthly"
      service = "Amazon Bedrock"
      limit   = var.text_check_monthly_budget_usd
    }
  }
}

resource "aws_budgets_budget" "service_monthly" {
  for_each = local.service_monthly_budgets

  name         = each.value.name
  budget_type  = "COST"
  limit_amount = each.value.limit
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "Service"
    values = [each.value.service]
  }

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

# A daily cost budget for Amazon Bedrock alone, in addition to the monthly
# budgets.
#
# This does not stop anything. What stops text checks is the app: it reserves
# units against TEXT_CHECK_DAILY_BUDGET_UNITS before each ApplyGuardrail call
# and refuses once the day's units are spent. AWS Budgets aggregates cost with
# a delay of hours, so it could never stop spending in time. It is the second
# net, for Bedrock spend the app does not count: the text-check role used by
# something other than the app, or a Bedrock resource created by hand. The
# monthly budgets would notice the same spend only after days of it; this one
# notices it the next day.
#
# Only actual-spend notifications: a forecast within a single day says nothing
# the actual figures do not.
resource "aws_budgets_budget" "bedrock_daily" {
  name         = "blindfold-chess-bedrock-daily"
  budget_type  = "COST"
  limit_amount = var.text_check_daily_budget_usd
  limit_unit   = "USD"
  time_unit    = "DAILY"

  # The Cost Explorer "Service" dimension value under which Bedrock, including
  # Guardrails, is billed.
  cost_filter {
    name   = "Service"
    values = ["Amazon Bedrock"]
  }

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
}
