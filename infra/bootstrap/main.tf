# Bootstrap root: the AWS resources that let the rest of the infrastructure be
# managed from CI, applied by a person with administrator access (AWS
# CloudShell) and never by CI.
#
# What lives here, and why it is a separate root from infra/aws:
#
# - The S3 bucket holding both roots' Terraform state.
# - GitHub Actions' OIDC provider and the two roles CI assumes: a read-only
#   plan role and an apply role.
# - The permissions boundary every role created by CI must carry.
#
# These decide what CI may do. If CI applied them, the apply role could widen
# its own permissions or the boundary it is held to; keeping them in a root
# that only a person applies is what makes the apply role's limits hold.
# CI still runs `terraform fmt -check` and `validate` on this root.
#
# Terraform is deliberately not a pnpm workspace package or a Turborepo task:
# it is not a Node package, and a turbo task would require terraform on every
# machine that runs the repository's checks.
#
# The region is pinned to us-east-1: IAM and Budgets are global services whose
# API lives there, and the state bucket is created there too.

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Project   = "blindfold-chess"
      ManagedBy = "terraform:infra/bootstrap"
    }
  }
}

# The account ID is read from the credentials in use rather than written in a
# file, so that it does not appear in this public repository.
data "aws_caller_identity" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id

  # Names shared with infra/aws. The apply role's permissions are scoped to
  # these names, so infra/aws must keep using them.
  app_role_prefix      = "blindfold-chess-app-"
  app_boundary_name    = "blindfold-chess-app-boundary"
  budget_name_prefix   = "blindfold-chess-"
  vercel_oidc_host     = "oidc.vercel.com"
  infra_aws_state_path = "aws"
}
