# The web app's avatar check calls Rekognition from Vercel Functions with
# credentials obtained through Vercel's OIDC token: the function presents the
# token, AWS checks it against this provider, and returns short-lived
# credentials for the role below. No access key exists anywhere.
#
# The issuer is the team-scoped one (https://oidc.vercel.com/<team>), which is
# what a project whose OIDC issuer mode is "Team" uses. In the "Global" mode
# the issuer would be https://oidc.vercel.com and the condition keys below
# would change accordingly. AWS validates the issuer itself, so no thumbprint
# is given.
resource "aws_iam_openid_connect_provider" "vercel" {
  url            = "https://oidc.vercel.com/${var.vercel_team_slug}"
  client_id_list = ["https://vercel.com/${var.vercel_team_slug}"]
}

locals {
  vercel_oidc_host = "oidc.vercel.com/${var.vercel_team_slug}"
  app_boundary_arn = "arn:aws:iam::${local.account_id}:policy/blindfold-chess-app-boundary"
}

# Only Vercel Production deployments of this project may assume the role:
# both `sub` and `aud` must match exactly (StringEquals, no wildcards). The
# app also skips AWS outside Production and answers from a stub, but this
# trust policy enforces the same rule on AWS's side, so a mistake in the app's
# environment detection cannot let a Preview or development deployment (whose
# `sub` ends in `environment:preview` / `environment:development`) spend money
# or reach the account. A wildcard on `sub` would admit every environment,
# including custom ones.
data "aws_iam_policy_document" "avatar_check_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.vercel.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.vercel_oidc_host}:sub"
      values   = ["owner:${var.vercel_team_slug}:project:${var.vercel_project_name}:environment:production"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.vercel_oidc_host}:aud"
      values   = ["https://vercel.com/${var.vercel_team_slug}"]
    }
  }
}

# The name must start with blindfold-chess-app- and the role must carry the
# boundary blindfold-chess-app-boundary: CI's apply role (infra/bootstrap) can
# create no other role. The boundary allows only DetectModerationLabels, so
# even a wider inline policy written here would grant nothing more.
resource "aws_iam_role" "avatar_check" {
  name                 = "blindfold-chess-app-avatar-check"
  description          = "Vercel Production (web): moderate uploaded avatars with Rekognition."
  assume_role_policy   = data.aws_iam_policy_document.avatar_check_trust.json
  permissions_boundary = local.app_boundary_arn
}

# Resource is "*" because Rekognition's DetectModerationLabels acts on image
# bytes sent in the request, not on an AWS resource, and so supports no
# resource-level permissions. The region condition narrows it to the one
# region the app is configured to call.
data "aws_iam_policy_document" "avatar_check" {
  statement {
    sid       = "DetectModerationLabels"
    actions   = ["rekognition:DetectModerationLabels"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "aws:RequestedRegion"
      values   = [var.rekognition_region]
    }
  }
}

resource "aws_iam_role_policy" "avatar_check" {
  name   = "detect-moderation-labels"
  role   = aws_iam_role.avatar_check.id
  policy = data.aws_iam_policy_document.avatar_check.json
}
