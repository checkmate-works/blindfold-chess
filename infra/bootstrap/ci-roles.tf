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
# The boundary allows nothing but the calls the app's checks make:
# rekognition:DetectModerationLabels (the avatar check) and
# bedrock:ApplyGuardrail (the text check). Each check has its own role in
# infra/aws whose inline policy grants only its own action; the boundary is
# the ceiling over all of them. It is defined here, in the root only a person
# applies, so CI cannot widen it. Adding an action an app role needs means
# changing the boundary here and applying this root by hand, then changing
# the role in infra/aws.

locals {
  state_bucket_arn  = aws_s3_bucket.state.arn
  infra_aws_objects = "${aws_s3_bucket.state.arn}/${local.infra_aws_state_path}/*"
  app_roles_arn     = "arn:aws:iam::${local.account_id}:role/${local.app_role_prefix}*"
  app_boundary_arn  = "arn:aws:iam::${local.account_id}:policy/${local.app_boundary_name}"
  vercel_oidc_arn   = "arn:aws:iam::${local.account_id}:oidc-provider/${local.vercel_oidc_host}/*"
  budgets_arn       = "arn:aws:budgets::${local.account_id}:budget/${local.budget_name_prefix}*"

  # A guardrail's ARN ends in a generated ID, not its name, so these cannot be
  # narrowed to blindfold-chess-* the way roles and budgets are; they are
  # narrowed to this account. Guardrail profiles are system-defined resources
  # (us.guardrail.v1:0 and the like), matched in any region and account.
  guardrails_arn         = "arn:aws:bedrock:*:${local.account_id}:guardrail/*"
  guardrail_profiles_arn = "arn:aws:bedrock:*:*:guardrail-profile/*"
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

  # The text check's role narrows this to its own guardrail; the boundary
  # admits the action on any of the account's guardrails and the guardrail
  # profiles cross-Region inference runs through, so that a new guardrail
  # does not need this root applied again.
  statement {
    sid       = "TextModeration"
    actions   = ["bedrock:ApplyGuardrail"]
    resources = [local.guardrails_arn, local.guardrail_profiles_arn]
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

  statement {
    sid       = "GuardrailsRead"
    actions   = ["bedrock:GetGuardrail", "bedrock:ListTagsForResource"]
    resources = [local.guardrails_arn]
  }

  statement {
    sid       = "GuardrailsList"
    actions   = ["bedrock:ListGuardrails"]
    resources = ["*"]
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

  # The text-check guardrail and its published versions (infra/aws). Not
  # bedrock:ApplyGuardrail: CI manages the guardrail and never uses it.
  # Creating or updating a guardrail with a cross-Region configuration also
  # needs permission on the guardrail profile it names.
  statement {
    sid = "Guardrails"
    actions = [
      "bedrock:CreateGuardrail",
      "bedrock:CreateGuardrailVersion",
      "bedrock:GetGuardrail",
      "bedrock:UpdateGuardrail",
      "bedrock:DeleteGuardrail",
      "bedrock:TagResource",
      "bedrock:UntagResource",
      "bedrock:ListTagsForResource",
    ]
    resources = [local.guardrails_arn]
  }

  statement {
    sid = "GuardrailProfiles"
    actions = [
      "bedrock:CreateGuardrail",
      "bedrock:UpdateGuardrail",
    ]
    resources = [local.guardrail_profiles_arn]
  }

  statement {
    sid       = "GuardrailsList"
    actions   = ["bedrock:ListGuardrails"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "infra_apply" {
  name   = "apply-infra-aws"
  role   = aws_iam_role.infra_apply.id
  policy = data.aws_iam_policy_document.infra_apply.json
}
