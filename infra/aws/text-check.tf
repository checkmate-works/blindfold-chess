# The web app's text check sends member-written text (comments and the like)
# to Amazon Bedrock Guardrails' ApplyGuardrail from Vercel Production
# functions, with credentials obtained through Vercel's OIDC token, exactly as
# the avatar check does with Rekognition (avatar-check.tf): no access key
# exists anywhere.
#
# The guardrail is a sensor, not a judge. It reports what it detects in all
# five content categories at the most sensitive strength and blocks nothing
# itself; which confidence level rejects a text, per category, is decided by
# constants in the app's code (apps/web, the text-check module), where the
# policy sits beside its tests and the evaluation numbers it was chosen from,
# and changes without a Terraform apply. Setting strengths and BLOCK actions
# here instead would split the policy between infra and code, where no test
# could cover it.

# Detect-only content filters. Each filter runs on input at strength HIGH
# (the guardrail reports every confidence level from LOW upwards, so the app
# can choose any threshold) with input action NONE, so ApplyGuardrail returns
# the assessments without intervening. The output side is disabled: the app
# checks text people wrote, never model output.
#
# Blocked messaging is required by the API even though nothing is blocked;
# the app never shows it.
#
# The tier is STANDARD rather than CLASSIC because only the Standard tier
# covers languages other than English, French and Spanish, and members write
# in Japanese and Portuguese too. The Standard tier requires cross-Region
# inference, so the guardrail names a guardrail profile
# (var.text_check_guardrail_profile), which lets Bedrock run the evaluation in
# another region of the same geography.
resource "aws_bedrock_guardrail" "text_check" {
  region                    = var.text_check_region
  name                      = "blindfold-chess-text-check"
  description               = "Detect-only content filters for member-written text; the web app decides what to reject."
  blocked_input_messaging   = "blocked"
  blocked_outputs_messaging = "blocked"

  content_policy_config {
    tier_config {
      tier_name = "STANDARD"
    }

    dynamic "filters_config" {
      for_each = toset(["HATE", "INSULTS", "SEXUAL", "VIOLENCE", "MISCONDUCT"])

      content {
        type            = filters_config.value
        input_enabled   = true
        input_strength  = "HIGH"
        input_action    = "NONE"
        output_enabled  = false
        output_strength = "NONE"
        output_action   = "NONE"
      }
    }
  }

  # The API takes the profile's ID or its ARN, but the Terraform provider
  # accepts only an ARN ("Invalid ARN Value" at plan for us.guardrail.v1:0).
  # A system-defined profile's ARN still carries the caller's account ID:
  # the API's pattern requires twelve digits there.
  cross_region_config {
    guardrail_profile_identifier = "arn:aws:bedrock:${var.text_check_region}:${data.aws_caller_identity.current.account_id}:guardrail-profile/${var.text_check_guardrail_profile}"
  }
}

# The app calls a numbered version (TEXT_CHECK_GUARDRAIL_VERSION), never the
# DRAFT, so a change to the guardrail reaches production only when a new
# version is published and the Vercel variable is moved to it.
#
# replace_triggered_by publishes a new version whenever the guardrail itself
# changes. skip_destroy keeps the version being replaced: the Vercel variable
# is set by hand, and deleting the version it still points to would make
# every check fail until someone updates it.
resource "aws_bedrock_guardrail_version" "text_check" {
  region        = var.text_check_region
  guardrail_arn = aws_bedrock_guardrail.text_check.guardrail_arn
  description   = "Published by Terraform (infra/aws) for the web app's text check."
  skip_destroy  = true

  lifecycle {
    replace_triggered_by = [aws_bedrock_guardrail.text_check]
  }
}

# A role of its own rather than a second policy on the avatar-check role: a
# shared role would give each check the other's permissions. The trust policy
# is the avatar check's (only Vercel Production deployments of this project,
# matched exactly on sub and aud), reused because the rule is the same.
#
# Like every role CI creates, the name starts with blindfold-chess-app- and
# the role carries the boundary blindfold-chess-app-boundary (infra/bootstrap,
# applied by a person). The boundary is what caps the role: ApplyGuardrail is
# in it only because infra/bootstrap added it there.
resource "aws_iam_role" "text_check" {
  name                 = "blindfold-chess-app-text-check"
  description          = "Vercel Production (web): check member-written text with Bedrock Guardrails."
  assume_role_policy   = data.aws_iam_policy_document.avatar_check_trust.json
  permissions_boundary = local.app_boundary_arn
}

# ApplyGuardrail on this guardrail only, plus the guardrail profile that
# cross-Region inference needs permission on. The profile is a
# system-defined resource that exists in every region of its geography, so
# its ARN is matched in any region and account; its name pins it to the one
# profile the guardrail uses. "<guardrail ARN>:*" covers a reference to a
# numbered version of the same guardrail and matches no other guardrail.
#
# No aws:RequestedRegion condition, unlike the avatar check's policy:
# cross-Region inference forwards the evaluation to other regions of the
# geography, and a condition pinned to one region could deny those forwarded
# calls. The guardrail's ARN already pins the region the app calls, since the
# guardrail exists only in var.text_check_region.
data "aws_iam_policy_document" "text_check" {
  statement {
    sid     = "ApplyGuardrail"
    actions = ["bedrock:ApplyGuardrail"]
    resources = [
      aws_bedrock_guardrail.text_check.guardrail_arn,
      "${aws_bedrock_guardrail.text_check.guardrail_arn}:*",
      "arn:aws:bedrock:*:*:guardrail-profile/${var.text_check_guardrail_profile}",
    ]
  }
}

resource "aws_iam_role_policy" "text_check" {
  name   = "apply-guardrail"
  role   = aws_iam_role.text_check.id
  policy = data.aws_iam_policy_document.text_check.json
}
