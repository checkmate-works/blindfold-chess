# Blindfold Chess

Free online platform to practice blindfold chess.

## Quick Start

### Prerequisites

- Node.js 24.x
- pnpm 10.x
- Docker (required by Supabase CLI)

The [Supabase CLI](https://supabase.com/docs/guides/local-development) is
bundled as a devDependency of this app (`pnpm install` brings it in), so do not
install it separately. `supabase/config.toml` is version-coupled to the CLI, so
run the bundled binary — `pnpm supabase ...` from `apps/web` — rather than a
globally installed one.

### Setup

```bash
# Install dependencies (from monorepo root)
pnpm install

# Copy Stockfish AI engine files (required for AI opponent)
pnpm run copy-stockfish

# Start Supabase local (works from apps/web or the repo root; first run downloads Docker images)
pnpm supabase start
```

After `pnpm supabase start` completes, retrieve the API keys by running `pnpm supabase status -o json`. Copy these values into `.env.local`:

```bash
pnpm supabase status -o json
cp .env.example .env.local
```

| `supabase status -o json` field | `.env.local` variable           | Notes                                         |
| ------------------------------- | ------------------------------- | --------------------------------------------- |
| `PUBLISHABLE_KEY`               | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public key used by the browser client         |
| `SECRET_KEY`                    | `SUPABASE_SERVICE_ROLE_KEY`     | Secret key for server-side operations         |
| `API_URL`                       | `NEXT_PUBLIC_SUPABASE_URL`      | Already defaulted to `http://127.0.0.1:55321` |

> **Tip:** These values are also visible in the `supabase start` output under "Authentication Keys" (Publishable / Secret) and "APIs" (Project URL).

The database connection strings need no editing — copying `.env.example` is
enough. Note what they set up, though: the app's **runtime** queries go through
the local Supavisor **session** pooler on port 55329
(`POSTGRES_URL_NON_POOLING`), which is the same pooler and the same mode
production runs on, while migrations and `drizzle-kit` talk to Postgres
directly on 55322. Keeping local on the same pooler mode is deliberate — its
behaviour differs from a direct connection (prepared statements are disabled,
connections pin a backend, and exhausting the pool fails rather than queues),
and those differences should surface here rather than on deploy. `supabase
status` does not print the pooler URL; the username is tenant-qualified as
`postgres.pooler-dev`.

```bash
# Apply database schema
pnpm db:run-migrate

# Seed initial data (categories)
pnpm db:seed

# Start development server
pnpm dev
```

Open [http://chess.localhost:3100](http://chess.localhost:3100) with your browser to see the result. The dev server uses that host and port instead of `localhost:3000` so it can run next to other projects on the same machine; see "Dev server (Next)" in [docs/local-development.md](docs/local-development.md).

## Local Development

Why the local ports and the dev server's host differ from the defaults, and
the database migration workflow (`pnpm db:run-migrate`, never
`drizzle-kit push`), are in [docs/local-development.md](docs/local-development.md).

### Google OAuth Setup (for Google Sign-In)

To test Google Sign-In — and "Add a Google account" on `/mypage/account` — locally, you need to configure OAuth credentials:

1. **Create OAuth credentials** in [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - Go to **APIs & Services** > **Credentials** > **Create Credentials** > **OAuth client ID**
   - Select **Web application** as the application type

2. **Register redirect URIs** in Google Cloud Console:

   | Field                         | Value                                     |
   | ----------------------------- | ----------------------------------------- |
   | Authorized JavaScript origins | `http://chess.localhost:3100`             |
   | Authorized redirect URIs      | `http://127.0.0.1:55321/auth/v1/callback` |

   > **Note:** The redirect URI points to the local Supabase Auth endpoint, not your Next.js app. For production, the redirect URI is `https://<reference-id>.supabase.co/auth/v1/callback` (see [authentication-setup.md](docs/authentication-setup.md)).

3. **Configure Supabase environment**:

   ```bash
   cp supabase/.env.example supabase/.env
   ```

   Edit `supabase/.env` and fill in the values from the Google Cloud Console:
   - `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` — your OAuth Client ID
   - `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` — your OAuth Client Secret

4. **Restart Supabase** to pick up the new environment variables:
   ```bash
   pnpm supabase stop && pnpm supabase start
   ```

For detailed authentication documentation, see [docs/authentication-setup.md](docs/authentication-setup.md).

### Local Test Data

For UI verification that depends on populated data (e.g. the practice leaderboard preview), seed predictable fixtures into local Supabase:

```bash
pnpm db:seed:dev
```

This creates 5 test users (`alice`/`bob`/`carol`/`dave`/`eve` @ `example.local`, password `dev-password`) and inserts `challenge_results` + `challenge_best_scores` rows distributed over the past 30 days, exercising both the weekly and all-time leaderboards. The script is idempotent (re-runs replace seed-user rows only) and refuses to run against any non-local DB or Supabase URL.

This is intentionally separate from `pnpm db:seed`, which seeds master data (ranks, glossary, etc.) and runs in production as well.

### Local Services

- **Supabase Studio**: http://127.0.0.1:55323
- **Mailpit (email testing)**: http://127.0.0.1:55324
- **PostgreSQL**: `postgresql://postgres:postgres@127.0.0.1:55322/postgres`
- **API**: http://127.0.0.1:55321

These are this project's own `553xx` ports, not the Supabase CLI defaults, so
it can run next to another local Supabase project. A `.env.local` written
before the move needs updating; see [Local ports](docs/local-development.md#local-ports).

To stop Supabase:

```bash
pnpm supabase stop
```

## Deployment

Deployment guide for Vercel and Supabase: monorepo Root Directory configuration, region selection, connecting the Supabase-Vercel integration (which owns the production database credentials — they are never set by hand), and which pooler each context connects through.

See [docs/deployment.md](docs/deployment.md) for details.

## Firewall

Production is behind the Vercel Firewall, configured in Vercel rather than in this repository. Crawlers are rate-limited there because a fast crawl of uncached pages fills the database session pooler.

See [docs/firewall.md](docs/firewall.md) for why each rule exists and how to read and change the live rules.

## Environment Variables

Configuration for site URL, database connection, Google Analytics, cookie consent banner, Sentry error tracking, and contact form (Resend).

See [docs/environment-variables.md](docs/environment-variables.md) for details.

## Authentication

User authentication via Supabase Auth. One account can have several login methods — email + password and Google (Apple Sign-In planned for the iOS app) — and the same account is shared across web and mobile. Users add and remove login methods and change their email address on `/mypage/account`.

Production Supabase does not read `supabase/config.toml`; the Dashboard has to be set to the same values by hand. See [docs/authentication-setup.md](docs/authentication-setup.md) for the key-to-Dashboard table ("Allow manual linking", "Secure email change", …), Google OAuth setup, and the email-change / password flows.

## Email (SMTP)

Production email delivery for Supabase Auth using Resend as the custom SMTP provider. Covers domain verification, SMTP credentials, Dashboard configuration, and email template setup.

See [docs/resend-smtp-setup.md](docs/resend-smtp-setup.md) for setup instructions.

## Admin Panel

Internal admin dashboard at `/admin` with Role-Based Access Control (RBAC). Requires Supabase Auth, a `user_roles` database table, and a Custom Access Token Hook.

See [docs/admin-panel-setup.md](docs/admin-panel-setup.md) for setup instructions.

## Moderation

Members report posts, comments, profiles, Kata and positions; the moderators
are emailed hourly and review the queue at `/admin/reports` within 24 hours.
Account-deletion and erasure requests have their own runbook.

See [docs/moderation-runbook.md](docs/moderation-runbook.md) and
[docs/account-erasure-runbook.md](docs/account-erasure-runbook.md).

## Avatar Storage

Profile avatar image upload using Supabase Storage. Requires a storage bucket with RLS policies.

See [docs/avatar-storage-setup.md](docs/avatar-storage-setup.md) for setup instructions.

## Support / Billing

Stripe-based support payments from the support page (`/support`): monthly support at $1, $5, $10 or $50 a month, and one-time support of any amount. Support is optional and unlocks nothing. The setup guide covers API keys, the Product and its lookup-keyed Prices, Webhook setup, the Customer Portal (including switching between monthly amounts), and environment variables.

See [docs/stripe-setup.md](docs/stripe-setup.md) for setup instructions.

## Cron Jobs

Scheduled jobs run as Vercel Cron Jobs, configured in `vercel.json` (`crons`
field) and implemented as route handlers under `src/app/api/cron/`. Four need
more than the deployment itself:

- **Monthly leaderboard badges** — every 1st of the month at UTC 01:00 (JST
  10:00), `/api/cron/grant-monthly-leaderboard-badges`. Needs only
  `CRON_SECRET` below.
- **Admin notification emails** — hourly,
  `/api/cron/deliver-admin-notifications`. Emails the operators what is new
  in the admin inbox (`/admin/notifications`): within the hour for what
  needs action, such as a reported post, and once a day (the run at UTC
  00:00, JST 09:00) for what is only for information, such as a block
  between members. Needs Resend and optionally `MODERATION_NOTIFY_EMAIL`
  ([docs/environment-variables.md](docs/environment-variables.md)), and is
  described in [docs/moderation-runbook.md](docs/moderation-runbook.md).
- **Avatar content check** — hourly at minute 20, `/api/cron/check-avatars`.
  Judges up to 25 avatars stored without the content check and records the
  verdict; a flagged avatar is kept and only left out of the app's
  leaderboard, with the Sentry warning `avatar-check-flagged`. In production
  it needs `AVATAR_CHECK_AWS_ROLE_ARN` and `AVATAR_CHECK_AWS_REGION`
  ([docs/environment-variables.md](docs/environment-variables.md));
  without them each run ends having judged nothing. Outside production a
  stub judges instead of AWS.
- **Post text check** — every ten minutes, `/api/cron/check-post-texts`.
  Judges up to 25 posts (oldest first, every topic) whose current text has no
  verdict, with Amazon Bedrock Guardrails, and records it; a flagged post is
  kept and only left out of the app's announcement comments, with the Sentry
  warning `text-check-flagged`. The same run then judges, from the same
  budget, published games, game comments, chunks, chunk edit requests, member
  articles (5 a run) and profile bios. Spends at most 6,666 text units (under $1) a
  UTC day, with emails to the moderators at about $0.50 and at the limit. In
  production it needs `TEXT_CHECK_AWS_ROLE_ARN`, `TEXT_CHECK_AWS_REGION`,
  `TEXT_CHECK_GUARDRAIL_ID` and `TEXT_CHECK_GUARDRAIL_VERSION`
  ([docs/environment-variables.md](docs/environment-variables.md)); without
  them each run ends having judged nothing. Outside production a stub judges
  instead of AWS. Operation is in
  [docs/moderation-runbook.md](docs/moderation-runbook.md), "The text check".

Every route handler authenticates incoming requests by comparing the `Authorization: Bearer <token>` header against `process.env.CRON_SECRET`. Vercel Cron Jobs automatically attach this header when a `CRON_SECRET` environment variable exists on the project, but **the value itself is not auto-generated — you must create and set it yourself**.

### Setting up `CRON_SECRET`

1. Generate a strong random secret locally:

   ```bash
   openssl rand -base64 32
   ```

   (or `openssl rand -hex 32` / `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`)

2. Register it on Vercel in the **Production** environment (at minimum). Either from the dashboard (Settings > Environment Variables) or via CLI:

   ```bash
   cd apps/web
   vercel env add CRON_SECRET production
   # paste the generated value when prompted
   ```

3. Redeploy so the new environment variable takes effect.

4. (Optional) Pull it into local `.env.local` for manual testing:

   ```bash
   vercel env pull .env.local
   ```

### Post-deploy checklist

After deploying, verify the following in the Vercel dashboard:

1. **Settings > Cron Jobs** - Confirm the job is registered and shows the correct schedule
2. **Settings > Environment Variables** - Confirm `CRON_SECRET` exists in the Production environment. If it is missing, all cron invocations will fail with `401 Unauthorized`.

## Available Scripts

Standard scripts (`pnpm dev`, `pnpm build`, `pnpm start`, `pnpm lint`, `pnpm test`) work as expected. Below are project-specific scripts worth noting:

- `pnpm run copy-stockfish` - Copy Stockfish AI engine files to public directory (required before first run)
- `pnpm db:seed` - Seed master data (ranks, glossary, etc.). Runs in production too
- `pnpm db:seed:dev` - Seed local-only fixtures (test users + challenge results). Refuses to run against non-local hosts
- `npx drizzle-kit generate --name=<migration_name>` - Generate migrations from schema changes (always specify `--name`)
- `pnpm db:run-migrate` - Run migrations + Supabase SQL (auto-detects Supabase)
- `pnpm db:studio` - Open Drizzle Studio (database GUI)
- `pnpm test` - Run unit tests once (use `pnpm test:watch` for watch mode)
- `pnpm test:db` - Run the `*.db.test.ts` files, which `pnpm test` leaves out, against the local Supabase Postgres (needs `pnpm supabase start`; fails when the database is unreachable)
- `pnpm test:e2e` - Run E2E tests in headless mode (auto-starts dev server)
- `pnpm capture-screenshots` - Capture practice page thumbnails for the practice menu

## Tech Stack

- Next.js 16 (App Router)
- TypeScript
- Tailwind CSS v4
- React 19
- Drizzle ORM
- PostgreSQL (Supabase)
- Playwright (E2E Testing)
- Vitest (Unit Testing)

## Practice Screenshots

Thumbnail screenshots for the practice menu page, including capture setup, script usage, and how to add new practices.

See [docs/practice-screenshots.md](docs/practice-screenshots.md) for details.

## License

AGPL-3.0-only, like the rest of the repository. See [License](../../README.md#license) in the root README for what it covers and what it does not.
