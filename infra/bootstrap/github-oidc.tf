# GitHub Actions signs in to AWS with its OIDC token; no access key is stored
# in GitHub. AWS validates the token issuer itself, so no thumbprint is given.
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

locals {
  github_oidc_host = "token.actions.githubusercontent.com"
}

# CI gets two roles instead of one.
#
# blindfold-chess-infra-plan can only read. It is assumed by plan jobs on pull
# requests and on main. A plan runs the code under review (provider and module
# code, external data sources), so a pull request must never hold credentials
# that can change anything.
#
# Its trust is bound to the GitHub Environment `infra-plan`, which exists only
# to give the plan job a `sub` of its own; it has no reviewer and no branch
# rule. A branch match (`ref:refs/heads/main`) would admit every job on main
# that may request an OIDC token, and the Claude issue pipelines are such jobs:
# they run on main with `id-token: write` and execute code written from an
# issue's text (`pnpm test`), which could then read the Terraform state with
# this role. A job gets the environment form of `sub` only when its workflow
# file names the environment, and those pipelines cannot change workflow files.
#
# blindfold-chess-infra-apply can change the resources of infra/aws. Its trust
# is bound to the GitHub Environment `infra`, not to a branch: the token's
# `sub` is `repo:<owner>/<repo>:environment:infra` only for a job that runs in
# that environment, and the environment admits only main and waits for a
# required reviewer. A branch match (`ref:refs/heads/main`) would also admit
# any other job on main, such as a workflow added later.
#
# Both trusts compare `sub` exactly. The form is the one GitHub issues for
# repositories created before 2026-07-15 (`repo:<owner>/<repo>:...`, without
# the numeric owner and repository IDs newer repositories get); a recreated
# repository would issue the new form and need these values changed.

data "aws_iam_policy_document" "infra_plan_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:sub"
      values   = ["repo:${var.github_repository}:environment:infra-plan"]
    }
  }
}

resource "aws_iam_role" "infra_plan" {
  name               = "blindfold-chess-infra-plan"
  description        = "GitHub Actions: read-only plan of infra/aws (jobs in the infra-plan environment)."
  assume_role_policy = data.aws_iam_policy_document.infra_plan_trust.json
}

data "aws_iam_policy_document" "infra_apply_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:sub"
      values   = ["repo:${var.github_repository}:environment:infra"]
    }
  }
}

resource "aws_iam_role" "infra_apply" {
  name               = "blindfold-chess-infra-apply"
  description        = "GitHub Actions: apply infra/aws, only from jobs in the infra environment."
  assume_role_policy = data.aws_iam_policy_document.infra_apply_trust.json
}
