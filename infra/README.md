# Infrastructure (AWS, Terraform)

The AWS side of the web app: the role Vercel Production assumes to check
uploaded avatars with Amazon Rekognition (`DetectModerationLabels`), the
Amazon Bedrock guardrail and role it uses to check member-written text
(`ApplyGuardrail`), the cost budgets, and what GitHub Actions needs to manage
them. This
file is the procedure of record for AWS, Terraform and the one-time
bootstrap; other documents link here instead of repeating it.

## Layout

| Root              | What it holds                                                                                                                                                                                                                                                                                                                   | Who applies it                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `infra/bootstrap` | State bucket, GitHub's OIDC provider, the CI roles `blindfold-chess-infra-plan` and `blindfold-chess-infra-apply`, the permissions boundary `blindfold-chess-app-boundary`                                                                                                                                                      | A person, from AWS CloudShell. CI only runs fmt and validate.  |
| `infra/aws`       | Vercel's OIDC provider, the app roles `blindfold-chess-app-avatar-check` and `blindfold-chess-app-text-check`, the guardrail `blindfold-chess-text-check` and its versions, the budgets `blindfold-chess-monthly`, `blindfold-chess-rekognition-monthly`, `blindfold-chess-bedrock-monthly` and `blindfold-chess-bedrock-daily` | GitHub Actions (`.github/workflows/infra.yml`), after approval |

Two roots so that CI cannot change its own permissions: the roles and the
boundary that limit CI are in the root CI never applies. The apply role can
create only roles named `blindfold-chess-app-*` that carry the boundary, and
the boundary allows nothing but `rekognition:DetectModerationLabels` and
`bedrock:ApplyGuardrail`.

`infra/` is neither a pnpm workspace package nor a Turborepo task. Terraform
is not a Node package, and a turbo task would require terraform on every
machine that runs the checks. `pnpm check:all` and `pnpm check:changed` run
`terraform fmt -check` on it when terraform is on PATH and print
`NOT RUN: terraform fmt (infra)` when it is not; `validate` and `plan` run in
CI only, since both need network access to the provider registry (and plan
needs AWS credentials).

State is in the S3 bucket `blindfold-chess-tfstate-<account ID>`
(versioned, AES256-encrypted, public access blocked), keys
`bootstrap/terraform.tfstate` and `aws/terraform.tfstate`, region `us-east-1`.
Locking uses Terraform's S3 lock file (`use_lockfile = true`). The bucket name
is passed with `-backend-config` because it contains the account ID.

### Outside Terraform

- **The AWS account itself**, and its root user's MFA.
- **Vercel's OIDC issuer mode** (a project setting).
- **Two Vercel environment variables**, Production only:
  `AVATAR_CHECK_AWS_ROLE_ARN` and `AVATAR_CHECK_AWS_REGION`. They are set by
  hand rather than with the Vercel Terraform provider, which needs a Vercel
  API token with access to the whole team: a long-lived secret, which is what
  moving to OIDC removes. There are only two values, and the role name is
  fixed, so the ARN never changes once the account exists.
- **Four more for the text check**, Production only:
  `TEXT_CHECK_AWS_ROLE_ARN`, `TEXT_CHECK_AWS_REGION`,
  `TEXT_CHECK_GUARDRAIL_ID` and `TEXT_CHECK_GUARDRAIL_VERSION` (see
  [Text check](#text-check-bedrock-guardrails)), set by hand for the same
  reason.
- **The GitHub environments `infra` and `infra-plan`** and the repository secrets
  `AWS_ACCOUNT_ID` and `INFRA_BUDGET_ALERT_EMAIL`.

## Bootstrap (once, in this order)

1. **AWS account.** Use an account dedicated to this project if you can: the
   budget covers the whole account, and in a dedicated account that total is
   exactly this project's spend. Turn on MFA for the root user, and work as
   an administrator IAM Identity Center user or IAM user, not as root.

2. **Vercel OIDC issuer mode.** In the `blindfold-chess` project's settings
   (Security, under OIDC Federation), check that the issuer mode is
   **Team**. `infra/aws` trusts the issuer
   `https://oidc.vercel.com/k0kishimas-projects`; the Global mode issues
   tokens from `https://oidc.vercel.com` instead, which this role would
   reject.

3. **Apply `infra/bootstrap` from AWS CloudShell** (signed in as an
   administrator, region `us-east-1`). The state bucket does not exist yet,
   so the first apply uses local state, which is then moved into the bucket.

   ```sh
   # Terraform for CloudShell (Amazon Linux 2023); the version must match ~> 1.17.
   sudo dnf install -y dnf-plugins-core
   sudo dnf config-manager --add-repo https://rpm.releases.hashicorp.com/AmazonLinux/hashicorp.repo
   sudo dnf install -y terraform
   terraform version

   git clone https://github.com/checkmate-works/blindfold-chess.git
   cd blindfold-chess/infra/bootstrap

   # First apply with local state (backend_override.tf is gitignored).
   printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
   terraform init
   terraform apply

   # Move the state into the bucket just created. Answer "yes" to copying it.
   rm backend_override.tf
   ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
   terraform init -migrate-state -backend-config="bucket=blindfold-chess-tfstate-${ACCOUNT_ID}"
   terraform state list   # now read from S3: the bucket, roles, policies, provider
   rm -f terraform.tfstate terraform.tfstate.backup
   ```

4. **GitHub.** In the repository settings:
   - Environments: create `infra`. Add yourself (or whoever approves AWS
     changes) as a required reviewer, and under deployment branches and tags
     choose selected branches with only `main`.
   - Environments: create `infra-plan` with no reviewer and no branch rule
     (GitHub also creates it by itself the first time the plan job runs). It
     only gives the plan job's token a `sub` that no other job has; pull
     requests must be able to use it, so it stays unrestricted.
   - Secrets and variables > Actions: add **repository** secrets (not
     environment secrets; the plan and apply jobs run in different
     environments and both read them) `AWS_ACCOUNT_ID` (the 12-digit account ID) and
     `INFRA_BUDGET_ALERT_EMAIL` (where budget alerts go).

5. **First apply of `infra/aws`.** Actions > Infra > Run workflow, on
   `main`. Read the plan in the log of the "Plan infra/aws" job, then approve
   the `infra` deployment the "Apply infra/aws" job waits for.

6. **Vercel environment variables**, for **Production only**:
   - `AVATAR_CHECK_AWS_ROLE_ARN` =
     `arn:aws:iam::<account ID>:role/blindfold-chess-app-avatar-check`
   - `AVATAR_CHECK_AWS_REGION` = `us-east-1` (the `rekognition_region`
     variable of `infra/aws`; change both together)

   Then redeploy Production so the functions read them.

7. **Confirm.**
   - Upload an avatar on production; it is accepted and shown.
   - Sentry receives no `avatar-check-unconfigured` message after the
     redeploy.
   - In the AWS Billing console, Budgets lists `blindfold-chess-monthly`
     ($20, the whole account) and `blindfold-chess-rekognition-monthly`
     ($10, Amazon Rekognition), each with three alerts (actual 50%, actual
     100%, forecast 100%) sent to the right address. Budgets e-mails that
     address directly, not through an SNS topic, so there is no subscription
     to confirm.

**If the code reaches production before steps 1 to 6 are done:** uploads are
still saved but left unchecked, and the app does not show an unchecked
avatar. Each upload, and the hourly avatar-check cron, reports
`avatar-check-unconfigured` to Sentry. Once the two variables are set and
Production is redeployed, the cron checks the uploads that were waiting.

## Text check (Bedrock Guardrails)

The web app checks member-written text with Amazon Bedrock Guardrails'
`ApplyGuardrail`, from Vercel Production through the role
`blindfold-chess-app-text-check` (the same OIDC trust as the avatar check).
The guardrail `blindfold-chess-text-check` only detects: it reports all five
content categories at strength HIGH and blocks nothing. Which confidence
rejects a text is decided by constants in the app's code, so changing it
needs no apply. Its tier is Standard (Japanese and Portuguese are not covered
by the Classic tier), which runs through the cross-Region guardrail profile
`us.guardrail.v1:0`.

The app limits itself to `TEXT_CHECK_DAILY_BUDGET_UNITS` text units a day
(under $1). The budgets `blindfold-chess-bedrock-monthly` (Amazon Bedrock,
$10 a month, the same three alerts as the others) and
`blindfold-chess-bedrock-daily` (Amazon Bedrock, $1 a day, e-mails at actual
50% and 100%) are a second net for spend the app does not count; Budgets
reports hours late, so they alert rather than stop.

To set it up, in this order (after the bootstrap above):

1. **Apply `infra/bootstrap` by hand** from CloudShell (as in
   [Day to day](#day-to-day)). This adds `bedrock:ApplyGuardrail` to the
   boundary and the guardrail permissions to the CI roles; without it the
   apply in step 2 fails with AccessDenied.
2. **Push to `main`.** CI plans `infra/aws`; read the plan in the job log,
   approve the `infra` environment, and the apply job creates the guardrail,
   its first version, the role and the daily budget.
3. **Vercel environment variables**, for **Production only**, from the
   apply job's outputs:
   - `TEXT_CHECK_AWS_ROLE_ARN` = `text_check_role_arn`
   - `TEXT_CHECK_AWS_REGION` = `us-east-1` (the `text_check_region`
     variable of `infra/aws`; change both together)
   - `TEXT_CHECK_GUARDRAIL_ID` = `text_check_guardrail_id`
   - `TEXT_CHECK_GUARDRAIL_VERSION` = `text_check_guardrail_version`

   Then redeploy Production so the functions read them.

Until the variables are set, the text check reports itself `unconfigured`
and the app shows no comments.

**When the guardrail changes**, the apply publishes a new version and keeps
the old one. Production stays on the old version until
`TEXT_CHECK_GUARDRAIL_VERSION` is set to the new `text_check_guardrail_version`
and Production is redeployed.

## Day to day

- **`infra/aws`:** change it on a branch. A pull request (if there is one)
  and the push to `main` run `terraform plan` in CI. The apply job then waits
  for approval of the `infra` environment; read the plan job's log first.
  The apply job plans again and applies that plan.
- **`infra/bootstrap`:** CI only checks its format and validity. Apply it by
  hand from CloudShell after the change is on `main`:

  ```sh
  cd blindfold-chess && git pull
  cd infra/bootstrap
  ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
  terraform init -backend-config="bucket=blindfold-chess-tfstate-${ACCOUNT_ID}"
  terraform apply
  ```

- **An apply fails with AccessDenied:** the apply role lacks a permission
  the change needs. Add it to `infra/bootstrap/ci-roles.tf` (keeping it
  scoped to the resources `infra/aws` manages), apply the bootstrap by hand,
  then rerun the workflow. An app role needing a new AWS action also needs
  it added to the boundary there.
- **Locally:** `terraform fmt -recursive infra` before committing. To
  validate, `terraform -chdir=infra/aws init -backend=false` and
  `terraform -chdir=infra/aws validate` (likewise for `infra/bootstrap`);
  neither touches AWS. After changing provider versions, refresh the lock
  files for every platform that runs Terraform:
  `terraform providers lock -platform=linux_amd64 -platform=linux_arm64 -platform=darwin_arm64`.

## When something does not work

**`Not authorized to perform sts:AssumeRoleWithWebIdentity`.** The token's
`sub` (or `aud`) does not equal what the role's trust policy expects. Compare
them:

- GitHub, plan role:
  `repo:checkmate-works/blindfold-chess:environment:infra-plan`. Apply role:
  `repo:checkmate-works/blindfold-chess:environment:infra` (a job with an
  `environment:` gets this form instead of the branch or pull request form).
  A plan job that fails this way right after the trust changed means
  `infra/bootstrap` has not been applied since. `aud` is
  `sts.amazonaws.com`. This is the form for repositories created before
  2026-07-15; a recreated repository issues a newer form that includes the
  numeric owner and repository IDs, and a customised OIDC subject template
  (`gh api repos/checkmate-works/blindfold-chess/actions/oidc/customization/sub`)
  changes it too. Update the trust policies in `infra/bootstrap` to match.
- Vercel, app role:
  `owner:k0kishimas-projects:project:blindfold-chess:environment:production`
  with `aud` `https://vercel.com/k0kishimas-projects`, issued by
  `https://oidc.vercel.com/k0kishimas-projects`. Check the issuer mode is
  Team, and that the team slug or project name has not changed (they are the
  `vercel_team_slug` and `vercel_project_name` variables of `infra/aws`). On
  production this shows up as avatar uploads answered with 503
  `check_unavailable`.

## Public repository

This repository is public, and so are its Actions logs. Nothing here writes
the AWS account ID or the alert e-mail address into a file: Terraform reads
the account ID from `aws_caller_identity`, and CI takes both values from
repository secrets, which Actions masks in logs. The account ID is not a
credential (knowing it grants nothing), but it is kept out all the same. For
the same reason a plan is never posted as a pull request comment, a job
summary or an artifact, none of which are masked; it stays in the job log.
Fork pull requests run only the check job and get no AWS credentials.

## Static access keys

The avatar check used to expect a static access key
(`AVATAR_CHECK_AWS_ACCESS_KEY_ID` / `AVATAR_CHECK_AWS_SECRET_ACCESS_KEY`).
Neither was ever registered in Vercel, so nothing needs switching over. If an
IAM user or access key was created in AWS for the avatar check, delete it.

## Options not taken

- **HCP Terraform** for state and runs: one more outside service, and a
  long-lived API token to keep secret.
- **The Vercel Terraform provider** for the environment variables: needs a
  team-wide Vercel API token, for a handful of values that rarely change.
- **DynamoDB state locking:** deprecated; the S3 lock file replaces it.
- **Passing the plan file to the apply job as an artifact:** artifacts of a
  public repository can be downloaded by anyone, and the plan file holds the
  alert address in clear. The apply job plans again instead.
