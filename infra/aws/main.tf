# The AWS resources the application uses, applied by GitHub Actions
# (.github/workflows/infra.yml): planned on pull requests and on pushes to
# main, applied after a reviewer approves the `infra` environment.
#
# - Vercel's OIDC provider and the role the web app's Vercel Production
#   functions assume to call Rekognition (avatar-check.tf).
# - The Bedrock guardrail that checks member-written text, its published
#   version, and the role Vercel Production functions assume to call
#   ApplyGuardrail on it (text-check.tf).
# - The cost budgets: monthly for the account, for Amazon Rekognition and for
#   Amazon Bedrock, and daily for Amazon Bedrock (budget.tf).
#
# The roles, OIDC provider and boundary that let CI manage these live in a
# separate root, infra/bootstrap, which only a person applies: CI's apply role
# must not be able to change its own permissions. Changing what this root
# needs IAM to allow (a new kind of resource, an action outside the app
# boundary) therefore starts with a change to infra/bootstrap.
#
# Terraform is deliberately not a pnpm workspace package or a Turborepo task:
# it is not a Node package, and a turbo task would require terraform on every
# machine that runs the repository's checks.
#
# The region is pinned to us-east-1: IAM and Budgets are global services whose
# API lives there, and the state bucket is there too. Rekognition is called in
# var.rekognition_region, which is independent of this.

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Project   = "blindfold-chess"
      ManagedBy = "terraform:infra/aws"
    }
  }
}

# The account ID is read from the credentials in use rather than written in a
# file, so that it does not appear in this public repository.
data "aws_caller_identity" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
}
