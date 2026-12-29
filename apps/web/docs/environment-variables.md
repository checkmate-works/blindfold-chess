# Environment Variables

Copy the example environment file and update as needed:

```bash
cp .env.example .env.local
```

## Configuration Options

### Site Configuration

```bash
# Base URL for your site (required for sitemap generation)
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

### Database (Required for Posts Feature)

```bash
# PostgreSQL connection string
# Local development only: Supabase local runs PostgreSQL on port 55322
# (this is the default in .env.example, so normally you set nothing).
#
# In production these are NOT set by hand: the Supabase-Vercel integration
# syncs POSTGRES_URL (transaction pooler) and POSTGRES_URL_NON_POOLING
# (session pooler), and the app prefers the session pooler at runtime.
# See docs/deployment.md for the setup flow and why the modes differ.
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres
```

### Authentication (Required for Sign-In Feature)

Used by Supabase Auth for Google Sign-In. Without these variables, the authentication feature is disabled and the app runs normally without sign-in capability.

```bash
# Supabase project URL and Publishable key
# Local development: Run `pnpm supabase start`, then `pnpm supabase status -o json` to retrieve API_URL and PUBLISHABLE_KEY
# Vercel/Production: synced by the Supabase-Vercel integration — do not enter
#                    them by hand, or they stop tracking key rotation
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key

# Supabase service role key (server-side only)
# Used for admin operations such as user management and bypassing RLS.
# Local development: Run `pnpm supabase status -o json` and copy SECRET_KEY
# Production: Supabase Dashboard → Project Settings → API Keys → service_role
# WARNING: Do NOT prefix with NEXT_PUBLIC_ — this key must never be exposed to the browser.
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

For authentication setup instructions, see [authentication-setup.md](authentication-setup.md).

### Sign in with Apple (Optional)

The Apple button and the key the server uses to revoke Apple tokens when an account is deleted. Setup, including where each value comes from: [authentication-setup.md](authentication-setup.md#sign-in-with-apple-setup).

```bash
# Build time: shows the Apple button on sign-in / sign-up and the account page.
NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED=true

# Server-only. Apple's token API: keeping and revoking refresh tokens.
APPLE_TEAM_ID=XXXXXXXXXX
APPLE_SIGN_IN_KEY_ID=XXXXXXXXXX
APPLE_SIGN_IN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
APPLE_SERVICES_ID=online.blindfoldchess.web
```

Without the four server variables Apple sign-in still works, but no refresh token is kept, so deleting an account cannot revoke its Sign in with Apple at Apple as Apple requires.

### Google Analytics (Optional)

The application supports Google Analytics 4 for usage tracking. To enable it:

1. Create a Google Analytics 4 property at [analytics.google.com](https://analytics.google.com/)
2. Get your Measurement ID (format: G-XXXXXXXXXX)
3. Add to your `.env.local` file:

```bash
# Google Analytics Measurement ID
NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX
```

#### Registrations by source

The web app sends GA4's `sign_up` event when a member finishes registering (`src/lib/analytics/track-sign-up.ts`). To see which link brought them:

1. Put UTM parameters on every link published elsewhere, for example `?utm_source=linkedin&utm_medium=social&utm_campaign=profile`. Keep the values lowercase; GA4 treats `LinkedIn` and `linkedin` as two sources.
2. In the GA4 property, mark `sign_up` as a key event, and list `accounts.google.com` and `appleid.apple.com` as unwanted referrals so that the trip through a provider's sign-in page is not taken for the source.
3. Read the event by **First user source / medium**.

Visitors who have not allowed analytics, and members who registered in the mobile app, are not in these figures.

### Cookie Consent Banner (Required for EU/UK users)

The consent banner is this repository's own code and needs no configuration: it stores the visitor's decision in a cookie and withholds Google Analytics until consent is granted. There is no dashboard to visit and no environment variable to set. Start at `src/app/_components/ConsentBanner.tsx` for the rationale and `src/lib/consent/` for the mechanism.

### Error Tracking (Optional)

The application supports Sentry for error tracking in production. To enable it:

1. Create a free account at [Sentry.io](https://sentry.io/)
2. Create a new project
3. Add the following environment variables:

```bash
# Sentry DSN for error tracking
# Get from: Sentry Dashboard → Settings → Projects → [Your Project] → Client Keys (DSN)
NEXT_PUBLIC_SENTRY_DSN=your-dsn-here

# For uploading source maps (improves error stack traces)
# Get from: Sentry Dashboard → Settings → Auth Tokens
SENTRY_AUTH_TOKEN=your-auth-token

# Required only if using SENTRY_AUTH_TOKEN
# Found in your Sentry project settings
SENTRY_ORG=your-organization-slug
SENTRY_PROJECT=your-project-name
```

**Note:** Error tracking is automatically disabled in development. Only `NEXT_PUBLIC_SENTRY_DSN` is required for basic error tracking. The auth token and related settings are optional but recommended for better debugging experience.

### Contact Form Email (Optional)

The application includes a contact form that uses [Resend](https://resend.com/) to send emails. To enable the contact form:

1. Create a free account at [resend.com](https://resend.com/)
2. Verify your domain or use the testing domain provided by Resend
3. Generate an API key from the Resend dashboard
4. Add the following environment variables:

```bash
# Resend API Key
# Get from: Resend Dashboard → API Keys
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Email address to send contact form emails FROM
# Must be a verified domain in Resend
CONTACT_FROM_EMAIL=noreply@yourdomain.com

# Email address to send contact form emails TO
# Where you want to receive inquiries
CONTACT_TO_EMAIL=contact@yourdomain.com
```

**Note:** Without these environment variables, the contact form page will still be accessible, but form submissions will fail. For testing purposes, you can use Resend's test mode which doesn't require domain verification.

#### Testing the Contact Form Locally

When testing the contact form in development:

1. **Test Mode Restrictions**: Resend's test mode only allows sending emails to the email address you used to sign up for Resend
2. **Configuration**: Set `CONTACT_TO_EMAIL` to your Resend account email address:
   ```bash
   CONTACT_FROM_EMAIL=onboarding@resend.dev
   CONTACT_TO_EMAIL=your-resend-signup-email@example.com
   ```
3. **Verification**: After submitting the form, check your inbox for the test email

#### Production Setup

For production use with custom recipient email addresses:

1. **Verify Your Domain**: Add and verify your domain in the Resend dashboard
   - Go to [resend.com/domains](https://resend.com/domains)
   - Add DNS records (SPF, DKIM, DMARC) to your domain
   - Wait for verification to complete

2. **Update Environment Variables**:
   ```bash
   CONTACT_FROM_EMAIL=noreply@yourdomain.com  # Use your verified domain
   CONTACT_TO_EMAIL=your-business-email@example.com  # Can be any email address
   ```

**Note**: The contact form only sends emails to `CONTACT_TO_EMAIL` (where you receive inquiries). Users who submit the form do not receive a copy. The `REPLY-TO` header is set to the user's email address, so you can reply directly from your email client.

### Admin Notification Emails (Optional)

Everything the site tells its operators about (reported content, a block
between members, a text or image the automated checks flagged, the text
check reaching its budget) is a notification in the admin inbox,
`/admin/notifications`. An hourly cron
(`/api/cron/deliver-admin-notifications`) emails what is new there: one
email an hour for the notifications that need action, and one a day (the
run at UTC 00:00) for those that are only for information. An hour or a day
with nothing new sends nothing. It sends through the same Resend account as
the contact form, so it needs `RESEND_API_KEY` and `CONTACT_FROM_EMAIL`
above.

```bash
# Where the emails go. Optional: when unset, they go to CONTACT_TO_EMAIL.
MODERATION_NOTIFY_EMAIL=moderation@yourdomain.com
```

If no recipient, sender or API key is set, the cron sends nothing, leaves
the notifications unmarked so a later run emails them, and raises the Sentry
warning `admin-notifications-notify-unconfigured`. The inbox itself needs no
configuration and keeps working. The cron also needs `CRON_SECRET` (see
`README.md`, Cron Jobs). What the emails contain and how the moderators use
them: [moderation-runbook.md](moderation-runbook.md).

### Avatar Image Check (Required in production)

Every avatar upload is checked with Amazon Rekognition before it is stored,
and an hourly cron (`/api/cron/check-avatars`) checks avatars uploaded before
the check existed. Only Vercel Production calls Rekognition; every other
environment answers with a stub (below).

Set these two in Vercel, **Production only**:

```bash
# The IAM role the function assumes through Vercel's OIDC token. Not a secret.
AVATAR_CHECK_AWS_ROLE_ARN=arn:aws:iam::<account-id>:role/blindfold-chess-app-avatar-check
# The region Rekognition is called in: the same value as the Terraform variable
# rekognition_region in infra/aws (default us-east-1).
AVATAR_CHECK_AWS_REGION=us-east-1
```

There is no access key. The function exchanges the OIDC token Vercel issues
for each request for short-lived credentials of the role, so no long-lived
secret exists to leak or rotate. The names avoid the `AWS_*` prefix because
Vercel reserves it, and on Vercel `AWS_REGION` is overwritten with the
function's own region. The role, its trust policy (only this project's
Production environment can assume it), its single permission
(`rekognition:DetectModerationLabels`) and the budget alert are managed with
Terraform; setting them up and changing them is described in
[infra/README.md](../../../infra/README.md). The two variables are entered by
hand in the Vercel dashboard rather than by Terraform, which would need an API
token valid for the whole Vercel team.

**Outside production the check is a stub.** The check calls AWS only when
nothing says the server is not production: a stub answers whenever
`NODE_ENV` is not `production` (local development, tests) or `VERCEL_ENV` is
`preview` or `development`. An unknown or missing `VERCEL_ENV` on a production
build therefore still calls AWS, so a misconfigured production deployment can
never pass images it did not check. The stub's answer is chosen with
`AVATAR_CHECK_STUB`, which only the stub reads:

```bash
# Optional, outside production only. passed (default), flagged or unavailable.
AVATAR_CHECK_STUB=passed
```

| `AVATAR_CHECK_STUB`      | Upload                                                         | Cron                                                                                |
| ------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| unset, empty or `passed` | Stored with verdict `passed`                                   | Records `passed`                                                                    |
| `flagged`                | 400 `image_rejected`; `reject_avatar` records the label `Stub` | Records `flagged`                                                                   |
| `unavailable`            | 503 `check_unavailable`, nothing stored                        | Counts the row as `failed` and leaves it unchecked; the run goes on to the next row |
| any other value          | Same as `unavailable`: a typo must not let an image through    | Same as `unavailable`                                                               |

An empty value counts as unset because a `.env` line `AVATAR_CHECK_STUB=`
reads as the empty string. A failed check in the cron is reported to Sentry as
`avatar-check-cron-failed`, and the run still ends with 200: one row the check
could not judge must not keep the rows after it unchecked, and the row is
tried again on the next run.

The stub replaces only the call to AWS. The per-member limit and the
service-wide daily budget apply in the same order as in production, so
`rateLimited` and the exhausted budget can be tried locally and on Preview
too.

**In production with either variable missing** the check is unconfigured:
uploads are stored without a verdict, so the app's leaderboards do not show
those avatars (the web shows them, checked or not), and every check that
finds a variable missing, at upload or in the cron, raises the Sentry warning
`avatar-check-unconfigured`. The upload is not
refused with a 503, because code reaching production before the AWS side is
ready would otherwise stop every avatar upload; once the variables are set,
the hourly cron judges the avatars stored meanwhile. The cron also needs
`CRON_SECRET` (see `README.md`, Cron Jobs). What a member sees when an image
is rejected or the check is down, and how moderators use the verdicts:
[moderation-runbook.md](moderation-runbook.md), The avatar image check.

### Member Articles (Optional)

Who may write member articles (会員記事): create and save them, publish
them, upload images into them, and see the "my articles" pages and menu
entry. Reading published member articles is not affected. Decided by
`canWriteMemberArticles` in `src/lib/articles/access.ts`, which reads the
variable on every call.

```bash
# Comma-separated user IDs (auth.users.id). Unset or empty: nobody may write.
# "*": every member may write. Whitespace around the IDs is ignored.
MEMBER_ARTICLES_ALLOWED_USER_IDS=
```

| `MEMBER_ARTICLES_ALLOWED_USER_IDS` | Who may write            |
| ---------------------------------- | ------------------------ |
| unset or empty                     | Nobody                   |
| `<id>,<id>`                        | Exactly the listed users |
| `*` (alone or among IDs)           | Every member             |

A member taken off the list keeps their articles: published ones stay up, and
they can still unpublish and delete them.

**Before setting it to `*`**, add member article bodies to the post text
check below. They are left out while only chosen members can write.

### Post Text Check (Required in production)

The text of members' posts is checked with Amazon Bedrock Guardrails
(`checkText` in `src/lib/content/text-check.ts`), and the app shows a text
only once the check has passed it. Only Vercel Production calls AWS; every
other environment answers with a stub (below), chosen by the same rule as the
avatar check.

Set these four in Vercel, **Production only**:

```bash
# The IAM role the function assumes through Vercel's OIDC token. Not a secret.
TEXT_CHECK_AWS_ROLE_ARN=arn:aws:iam::<account-id>:role/blindfold-chess-app-text-check
# The region ApplyGuardrail is called in: the same value as the Terraform
# variable text_check_region in infra/aws (default us-east-1).
TEXT_CHECK_AWS_REGION=us-east-1
# The guardrail and its numbered version: the Terraform outputs
# text_check_guardrail_id and text_check_guardrail_version. A change to the
# guardrail publishes a new version, and this variable must then move to it.
TEXT_CHECK_GUARDRAIL_ID=<id>
TEXT_CHECK_GUARDRAIL_VERSION=1
```

As with the avatar check there is no access key: the function exchanges
Vercel's OIDC token for short-lived credentials of a role of its own, which
only this project's Production environment can assume and which may call
`bedrock:ApplyGuardrail` on this guardrail only. The guardrail uses
cross-Region inference, so a text sent to `TEXT_CHECK_AWS_REGION` may be
processed in another AWS region of the same geography. Setting up the AWS
side: [infra/README.md](../../../infra/README.md).

**Outside production the check is a stub**, answering from
`TEXT_CHECK_STUB`, which only the stub reads:

```bash
# Optional, outside production only. passed (default), flagged or unavailable.
TEXT_CHECK_STUB=passed
```

| `TEXT_CHECK_STUB`        | Result                                                        |
| ------------------------ | ------------------------------------------------------------- |
| unset, empty or `passed` | `passed`                                                      |
| `flagged`                | `flagged`, for the category `INSULTS`                         |
| `unavailable`            | The check fails; the text stays unchecked and is tried again  |
| any other value          | Same as `unavailable`: a typo must not let every text through |

**Daily budget.** Each text costs one unit per 1,000 characters (rounded up),
and at most 6,666 units are spent per UTC day (under $1.00). The units are
reserved before AWS is called, and a text that would go over the limit is not
sent at all; it stays unchecked until the next UTC day. The stub reserves
units exactly as the service does, so the exhausted budget can be tried
locally and on Preview. Usage is kept in the table `text_check_usage`.
When half the budget (3,333 units, about $0.50) is spent, and when the
budget is reached, a notification is put in the admin inbox once a day, with
the Sentry warnings `text-check-budget-half` / `text-check-budget-exhausted`.
The admin notification emails above carry it: the half notice in the daily
summary, the reached one within the hour.

**In production with any of the four variables missing** the check is
unconfigured: no text is judged, so the app shows none of the texts that
need a verdict, and every check raises the Sentry warning
`text-check-unconfigured` (variable names only). Nothing is reserved from the
budget then.
