# What the CI roles may do, and the boundary that caps the roles CI creates.
#
# The apply role can create IAM roles, and the power to create a role is, left
# unchecked, the power to become an administrator: create a role with
# AdministratorAccess that CI itself can assume. It is held to three limits:
#
# - It can create and change only roles whose name starts with
#   `blindfold-chess-app-`.
# - It can create such a role, or put an inline policy on one, only when the
#   role carries the permissions boundary `blindfold-chess-app-boundary`, and
#   it is explicitly denied removing or replacing a boundary. Whatever policy
#   CI writes, the role's effective permissions stay within the boundary.
# - It cannot attach managed policies at all.
#
# The boundary allows nothing but rekognition:DetectModerationLabels. It is
# defined here, in the root only a person applies, so CI cannot widen it.
# Adding an action an app role needs means changing the boundary here and
# applying this root by hand, then changing the role in infra/aws.

locals {
  state_bucket_arn  = aws_s3_bucket.state.arn
  infra_aws_objects = "${aws_s3_bucket.state.arn}/${local.infra_aws_state_path}/*"
  app_roles_arn     = "arn:aws:iam::${local.account_id}:role/${local.app_role_prefix}*"
  app_boundary_arn  = "arn:aws:iam::${local.account_id}:policy/${local.app_boundary_name}"
  vercel_oidc_arn   = "arn:aws:iam::${local.account_id}:oidc-provider/${local.vercel_oidc_host}/*"
  budgets_arn       = "arn:aws:budgets::${local.account_id}:budget/${local.budget_name_prefix}*"
}

resource "aws_iam_policy" "app_boundary" {
  name        = local.app_boundary_name
  description = "Permissions boundary for roles created by CI (blindfold-chess-app-*)."
  policy      = data.aws_iam_policy_document.app_boundary.json
}

data "aws_iam_policy_document" "app_boundary" {
  statement {
    sid       = "AvatarModeration"
    actions   = ["rekognition:DetectModerationLabels"]
    resources = ["*"]
  }
}

# Read-only. A plan refreshes every resource of infra/aws, so this reads the
# same resources the apply role writes, and nothing else. Plans run with
# -lock=false, so the role needs no write access to the state bucket either.
data "aws_iam_policy_document" "infra_plan" {
  statement {
    sid       = "StateList"
    actions   = ["s3:ListBucket"]
    resources = [local.state_bucket_arn]
  }

  statement {
    sid       = "StateRead"
    actions   = ["s3:GetObject"]
    resources = [local.infra_aws_objects]
  }

  statement {
    sid       = "IamRead"
    actions   = ["iam:Get*", "iam:List*"]
    resources = [local.app_roles_arn, local.vercel_oidc_arn]
  }

  statement {
    sid       = "IamListOidcProviders"
    actions   = ["iam:ListOpenIDConnectProviders"]
    resources = ["*"]
  }

  statement {
    sid       = "BudgetsRead"
    actions   = ["budgets:ViewBudget", "budgets:ListTagsForResource"]
    resources = [local.budgets_arn]
  }
}

resource "aws_iam_role_policy" "infra_plan" {
  name   = "plan-infra-aws"
  role   = aws_iam_role.infra_plan.id
  policy = data.aws_iam_policy_document.infra_plan.json
}

data "aws_iam_policy_document" "infra_apply" {
  statement {
    sid       = "StateList"
    actions   = ["s3:ListBucket"]
    resources = [local.state_bucket_arn]
  }

  # Covers the state object and its lock file (aws/terraform.tfstate.tflock).
  statement {
    sid       = "StateReadWrite"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = [local.infra_aws_objects]
  }

  statement {
    sid       = "AppRoleCreateWithBoundary"
    actions   = ["iam:CreateRole", "iam:PutRolePolicy"]
    resources = [local.app_roles_arn]

    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [local.app_boundary_arn]
    }
  }

  statement {
    sid = "AppRoleManage"
    actions = [
      "iam:GetRole",
      "iam:UpdateRole",
      "iam:UpdateAssumeRolePolicy",
      "iam:DeleteRole",
      "iam:TagRole",
      "iam:UntagRole",
      "iam:GetRolePolicy",
      "iam:DeleteRolePolicy",
      "iam:ListRolePolicies",
      "iam:ListAttachedRolePolicies",
      "iam:ListInstanceProfilesForRole",
    ]
    resources = [local.app_roles_arn]
  }

  # An explicit deny wins over any allow, including one CI might gain later.
  statement {
    sid    = "KeepBoundary"
    effect = "Deny"
    actions = [
      "iam:DeleteRolePermissionsBoundary",
      "iam:PutRolePermissionsBoundary",
    ]
    resources = ["*"]
  }

  statement {
    sid = "VercelOidcProvider"
    actions = [
      "iam:CreateOpenIDConnectProvider",
      "iam:GetOpenIDConnectProvider",
      "iam:DeleteOpenIDConnectProvider",
      "iam:AddClientIDToOpenIDConnectProvider",
      "iam:RemoveClientIDFromOpenIDConnectProvider",
      "iam:UpdateOpenIDConnectProviderThumbprint",
      "iam:TagOpenIDConnectProvider",
      "iam:UntagOpenIDConnectProvider",
      "iam:ListOpenIDConnectProviderTags",
    ]
    resources = [local.vercel_oidc_arn]
  }

  statement {
    sid       = "IamListOidcProviders"
    actions   = ["iam:ListOpenIDConnectProviders"]
    resources = ["*"]
  }

  statement {
    sid = "Budgets"
    actions = [
      "budgets:ViewBudget",
      "budgets:ModifyBudget",
      "budgets:TagResource",
      "budgets:UntagResource",
      "budgets:ListTagsForResource",
    ]
    resources = [local.budgets_arn]
  }
}

resource "aws_iam_role_policy" "infra_apply" {
  name   = "apply-infra-aws"
  role   = aws_iam_role.infra_apply.id
  policy = data.aws_iam_policy_document.infra_apply.json
}
