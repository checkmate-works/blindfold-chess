# Authentication Setup

## Overview

User authentication is **Supabase Auth**. One account can have several login methods linked to it:

| Login method     | Web | Mobile app                                            | Notes                                                                                                                         |
| ---------------- | --- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Email + password | ○   | ○                                                     | A password is set or changed through the recovery email (`/reset-password`), never typed into the account page                |
| Google           | ○   | ○ (`EXPO_PUBLIC_OAUTH_PROVIDERS` lists `google`)      | The same provider can be linked more than once (work and personal). One Google account can belong to only one of our accounts |
| Apple            | ○   | ○ iOS always; Android when the variable lists `apple` | The web button appears once `NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED=true`. Same rules as Google for linking and removal            |

Apple counts as a web login method, so an account made with Sign in with Apple in the iOS app can sign in on the web with the same Apple ID.

Linking, unlinking and changing the email address happen on the web account page (`/mypage/account`). The reasoning behind the design (why several identities of one provider are allowed, the "keep a web login" rule for removal, why passwords go through the recovery email) is in the TSDoc of `apps/web/src/app/[locale]/(protected)/mypage/(confirmed)/account/page.tsx` and in `packages/features/src/account/login-methods.ts`.

Supabase Auth also links a Google sign-in whose email matches an existing account **automatically**; that is always on and has no setting (it is separate from "Allow manual linking" below).

**Production does not read `supabase/config.toml`.** Local runs use `config.toml`, production uses the Supabase Dashboard, and the values are kept identical by hand (except the email templates, which [a command sends](#authentication--emails--templates)). Never with `supabase config push`, which would replace production's auth config with the local-only values. When you change a key in `config.toml`, update this document and the Dashboard too.

## Supabase Project Settings

### Data API (PostgREST)

When creating the Supabase project, **disable** the "Autogenerate a RESTful API for your public schema" option.

This project uses `supabase-js` only for Auth (GoTrue). Database access is handled directly via Drizzle ORM + `postgres`, so the auto-generated REST API (PostgREST) is not needed. Leaving it enabled exposes an unused endpoint and unnecessarily increases the attack surface. The deploy SQL also leaves the `anon` and `authenticated` roles no privilege on any `public` table (the closing block of `drizzle/supabase/foreign_keys_and_grants.sql`), so the endpoint serves nothing even if this setting is turned back on; the setting is the outer lock, not the only one.

> **Note:** Disabling the Data API does not affect Auth functionality. `supabase.auth.*` methods communicate with GoTrue (`/auth/v1/...`), which is independent of PostgREST (`/rest/v1/...`).

## Supabase Dashboard Settings (production)

The `config.toml` key next to each item is what local development reads. Dashboard labels are as of 2026-11; if the UI moves, search for the setting by the meaning of the `config.toml` key.

### Authentication > Sign In / Providers

| Dashboard item             | Value  | `config.toml`                      | Used for                                                                                                                         |
| -------------------------- | ------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Allow new users to sign up | ON     | `[auth] enable_signup`             | Registration                                                                                                                     |
| Allow manual linking       | **ON** | `[auth] enable_manual_linking`     | "Add a Google / Apple account" and "Remove" on the account page (`linkIdentity` / `unlinkIdentity`). Both fail while this is OFF |
| Allow anonymous sign-ins   | OFF    | `[auth] enable_anonymous_sign_ins` | Not used                                                                                                                         |

**Email** (same page, under Auth Providers)

| Dashboard item          | Value              | `config.toml`                         | Used for                                                                                                                                        |
| ----------------------- | ------------------ | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Enable Email provider   | ON                 | `[auth.email] enable_signup`          | Sign-up and sign-in with email + password                                                                                                       |
| Confirm email           | ON                 | `[auth.email] enable_confirmations`   | Confirm the address before the first sign-in                                                                                                    |
| Secure email change     | ON                 | `[auth.email] double_confirm_changes` | An email change is confirmed from **both** the old and the new address (older Dashboards call it "Double confirm email changes")                |
| Secure password change  | ON                 | `[auth.email] secure_password_change` | A session older than 24h must re-authenticate to change its password. The app changes passwords through the recovery link, so it has no such UI |
| Minimum password length | `6`                | `[auth] minimum_password_length`      | Same value as `MIN_PASSWORD_LENGTH` in `apps/web/src/config.ts`                                                                                 |
| Password Requirements   | Letters and digits | `[auth] password_requirements`        | Same rule as `src/lib/validations/password.ts` (`letters_digits`)                                                                               |
| Email OTP Length        | `6`                | `[auth.email] otp_length`             | Digits in the code the mobile app asks for at sign-up. The app accepts up to 10 digits and leaves the check to Supabase, so it needs no change  |
| Email OTP Expiration    | `3600` (seconds)   | `[auth.email] otp_expiry`             | How long that code (and the confirmation link in the same email) stays valid                                                                    |

**Google** — see [Google Sign-In Setup](#google-sign-in-setup) below.

**Apple** — see [Sign in with Apple Setup](#sign-in-with-apple-setup) below.

### Authentication > URL Configuration

| Dashboard item | Value                                                                                                                     | `config.toml`                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Site URL       | The production URL (`https://your-domain.com`)                                                                            | `[auth] site_url`                 |
| Redirect URLs  | `https://your-domain.com/**`, `blindfold-chess://auth-callback` (mobile app), plus `http://chess.localhost:3100/**` (dev) | `[auth] additional_redirect_urls` |

Every authentication email links to `{{ .SiteURL }}/auth/callback?...`, so a wrong Site URL sends the links to the wrong site.

### Authentication > Emails > Templates

The three authentication emails (sign-up confirmation, password recovery, email change) are sent from `supabase/templates/*.html` and `config.toml` with `pnpm --filter web email:push`, not edited in the Dashboard. Steps are in [resend-smtp-setup.md](resend-smtp-setup.md), section "3. Set Up Email Templates". Sending from the project's own domain needs the Resend setup in the same document first.

### Authentication > Rate Limits

Corresponds to `[auth.rate_limit]` locally. The email send budget (`email_sent`) applies on top of the app's own per-user limits for the account page actions (`RATE_LIMITS.requestEmailChange` / `requestPasswordSetup` in `apps/web/src/lib/security/rate-limit.ts`).

## Google Sign-In Setup

### 1. Create OAuth Credentials in Google Cloud Console

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Select your project (or create a new one)
3. Navigate to **APIs & Services** > **Credentials**
4. If prompted to configure the **OAuth consent screen**, complete it first:
   - Select **External** as user type
   - Fill in the required fields (app name, support email)
   - Add scopes: `email`, `profile`, `openid`

   > **Note:** Even if you only configure `email` and `openid` here, Supabase Auth (GoTrue) hardcodes `email` and `profile` as default scopes for the Google provider. The client-side `scopes` parameter is additive and cannot replace these defaults. As a result, Google's consent screen will always show "name and profile picture" permission. See: https://github.com/supabase/auth/blob/master/internal/api/provider/google.go
   - The app starts in **Testing** mode — add your Google account as a test user for local development

5. Click **Create Credentials** > **OAuth client ID**
6. Select **Web application** as the application type
7. Configure the following:

| Field                         | Value                                                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Authorized JavaScript origins | `http://chess.localhost:3100` (dev), `https://your-domain.com` (prod)                                           |
| Authorized redirect URIs      | `http://127.0.0.1:55321/auth/v1/callback` (local), `https://<reference-id>.supabase.co/auth/v1/callback` (prod) |

> **Tip:** `<reference-id>` is the short alphanumeric string shown as **Project ID** ("Reference used in APIs and URLs.") in Supabase Dashboard > **Project Settings** > **General**. It is the subdomain of your Supabase URL (e.g., `abcdefghijkl.supabase.co`), not a UUID.

8. Save and note the **Client ID** and **Client Secret**

> **Note:** The redirect URI points to Supabase's callback endpoint, not your application. Supabase handles the OAuth flow and redirects back to your app after authentication.

### 2. Enable Google Provider in Supabase

1. Go to [Supabase Dashboard](https://supabase.com/dashboard)
2. Select your project
3. Navigate to **Authentication** > **Sign In / Providers**
4. Find **Google** and enable it
5. Enter the **Client ID** and **Client Secret** from Step 1

### 3. Configure Redirect URLs in Supabase

As in [URL Configuration](#authentication--url-configuration) above.

### 4. Environment Variables

The following environment variables are required (should already exist if Supabase is set up):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<reference-id>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Both values can be found in Supabase Dashboard > **Project Settings** > **API** under **Project URL** and **Project API keys** (`anon` `public`). If your project is integrated with Vercel, these are automatically set as environment variables on the Vercel side.

No additional environment variables are needed for Google Sign-In — the provider configuration is managed entirely in the Supabase Dashboard.

### 5. Verify Sign-In

1. Start the development server: `pnpm dev`
2. Navigate to the sign-in page
3. Click "Sign in with Google"
4. You should be redirected to Google's consent screen and back to `chess.localhost:3100` after authentication

### 6. Verify Linking

Signed in, open `/mypage/account`:

1. **Add a Google account** → pick a different Google account → a second Google row appears
2. **Remove** on either row → confirm → the row disappears
3. Pick a Google account that is already linked → the page reports that it is already linked to this or another account

## Email Change and Password Set-up

Both complete through confirmation emails; the account page never takes a password. In production they need the [Resend setup](resend-smtp-setup.md).

- **Email change**: both the current and the new address receive a confirmation email; the change completes once the links in both (`/auth/callback?type=email_change`) have been opened. The first link opened is acknowledged with "open the other one too". The links use `token_hash`, not the PKCE `?code=`, so they work on a device other than the one that started the change.
- **Set / change password**: the recovery email is sent to the signed-in address and the password is chosen on `/reset-password`. A Google-only user gets an email + password login this way.

## Local Development (Supabase CLI)

When running Supabase locally via `pnpm supabase start`, configuration works differently from production:

- **Auth settings** come from `supabase/config.toml` (not the Dashboard) — the `config.toml` column in the tables above. After changing it, run `pnpm supabase stop && pnpm supabase start` (the database is kept).
- **Google credentials** are loaded from `supabase/.env`. `config.toml` references them via `env()` (e.g. `client_id = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)"`). Without them Google rejects the `client_id`, so both sign-in and "Add a Google account" stop at Google's error page.
- **Emails** land in [Mailpit](http://127.0.0.1:55324), including both email-change confirmations. Their links point at the `site_url` (`chess.localhost:3100`), so open them in the browser you run the dev server in.

### Setting Up Google Sign-In Locally

1. **Create OAuth credentials** in [Google Cloud Console](https://console.cloud.google.com/apis/credentials) if you haven't already (see [Step 1 above](#1-create-oauth-credentials-in-google-cloud-console))

2. **Register the local redirect URI** in Google Cloud Console:
   - Add `http://127.0.0.1:55321/auth/v1/callback` to **Authorized redirect URIs**
   - This points to the local Supabase Auth endpoint (port 55321), not the Next.js dev server

3. **Configure Supabase environment**:

   ```bash
   cp supabase/.env.example supabase/.env
   ```

   Edit `supabase/.env` and set:

   ```bash
   SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=<your-google-client-id>
   SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=<your-google-client-secret>
   ```

4. **Restart Supabase** to pick up the new environment variables:
   ```bash
   pnpm supabase stop && pnpm supabase start
   ```

### chess.localhost vs localhost vs 127.0.0.1

The `site_url` in `config.toml` is set to `http://chess.localhost:3100` (not `http://localhost:3100` or `http://127.0.0.1:3100`). Browsers treat the three hosts as different origins, each with its own cookies, so the `site_url` must be the exact origin you open the dev server at; otherwise the cookies set after OAuth authentication are not readable by the app. Why that origin is `chess.localhost` rather than `localhost` is explained under "Dev server (Next)" in [local-development.md](local-development.md).

If Google Cloud Console refuses `http://chess.localhost:3100` as an Authorized JavaScript origin, leave the dev origin out. Sign-in here is a full-page redirect through Supabase Auth, which checks only the Authorized redirect URI; JavaScript origins matter to Google's in-page (popup / One Tap) flows, which this app does not use.

The Supabase API URL (`http://127.0.0.1:55321`) uses `127.0.0.1` because that is the address Supabase CLI binds to. The redirect URI in Google Cloud Console must also use `127.0.0.1` to match.

## Sign in with Apple Setup

One Apple setup serves three entry points:

| Entry point              | Flow                                          | Apple client ID used                          |
| ------------------------ | --------------------------------------------- | --------------------------------------------- |
| Web (button and linking) | Redirect through Supabase's hosted page       | The **Services ID**                           |
| Android app              | The same redirect, in an in-app browser       | The **Services ID**                           |
| iOS app                  | Native sheet, ID token to `signInWithIdToken` | The **bundle ID** `online.blindfoldchess.app` |

Apple also requires that deleting an account revokes its Sign in with Apple tokens. The server does that itself (`revokeAppleTokens` in `src/lib/apple/refresh-tokens.ts`, called from `deleteAccount` and the purge cron) with the refresh tokens it keeps in `apple_refresh_tokens`; it needs the key in step 6 to talk to Apple. Without those variables sign-in still works, but no token is kept, so a deletion has nothing to revoke at Apple. If the variables are removed after tokens were kept, the purge holds those accounts back (and reports to Sentry) until they are set again.

Requires Apple Developer Program membership. Labels below are as of 2026-12.

### 1. App ID (already exists for the iOS app)

[Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list) > **Identifiers** > the App ID `online.blindfoldchess.app` > **Capabilities**: **Sign in with Apple** is checked (as the **primary** App ID). Save if you changed it.

### 2. Services ID (the web's client ID)

1. **Identifiers** > **+** > **Services IDs** > Continue.
2. Description: e.g. `Blindfold Chess Web`. Identifier: a reverse-DNS name that is **not** the bundle ID, e.g. `online.blindfoldchess.web`. Register.
3. Open the new Services ID, check **Sign in with Apple**, then **Configure**:
   - Primary App ID: `online.blindfoldchess.app`
   - Domains and Subdomains: `<reference-id>.supabase.co` (no `https://`)
   - Return URLs: `https://<reference-id>.supabase.co/auth/v1/callback`

   `<reference-id>` is the Supabase Project ID (see the tip under Google step 1). Apple sends the user back to Supabase, not to our domain, so our own domain is not listed here.

4. Done > Continue > Save.

### 3. Key

1. **Keys** > **+**. Name: e.g. `Sign in with Apple`. Check **Sign in with Apple** > **Configure** > Primary App ID `online.blindfoldchess.app` > Save.
2. Continue > Register > **Download** the `AuthKey_<KEY_ID>.p8`. Apple lets you download it **once**; keep it in the password manager, never in the repository.
3. Note the **Key ID** (on the key's page) and the **Team ID** (top right of the developer portal, also under Membership details; it is also `appleTeamId` in `apps/mobile/eas.json`).

An existing `.p8` is very likely not this key. Three kinds share the file name pattern and none stands in for another:

| Kind                      | Created in                                          | Used for                              |
| ------------------------- | --------------------------------------------------- | ------------------------------------- |
| App Store Connect API key | App Store Connect > Users and Access > Integrations | Uploading builds, editing the listing |
| APNs key                  | Developer portal > Keys                             | Push notifications                    |
| Sign in with Apple key    | Developer portal > Keys                             | This setup                            |

A Sign in with Apple key is also bound to the Primary App ID chosen when it was made, so one created for another app of the same team does not sign for this one. Create a key per app; a new key leaves the existing ones working.

In the password manager, store the `.p8` as a file attachment with the Key ID, Team ID, Services ID and Primary App ID beside it, and list the places that hold a copy (the Vercel variable in step 7 and the GitHub secret in step 6): those are what to replace if the key is ever revoked.

### 4. Private Email Relay (for "Hide My Email")

A user who picks "Hide My Email" gets an `@privaterelay.appleid.com` address. Apple delivers mail to it only from registered senders, so without this step our confirmation and recovery emails to those users are silently dropped.

**Services** > **Sign in with Apple for Email Communication** > Configure > **+** next to Email Sources. With Resend ([resend-smtp-setup.md](resend-smtp-setup.md)) two entries are needed, because the two checks Apple makes look at different domains:

| Field                  | Entry                                                                    | What it satisfies                                                                                     |
| ---------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Domains and Subdomains | `send.<your-domain>` — the Return-Path subdomain                         | SPF. Apple checks the envelope sender's domain, and the registered domain must match it exactly       |
| Email Addresses        | The sender address of Supabase's SMTP settings (`noreply@<your-domain>`) | The match of the message's From address against the registered sources, made after SPF or DKIM passed |

Resend puts the SPF record on `send.<your-domain>`, not on the domain itself (`dig +short TXT send.<your-domain>` shows `v=spf1 include:amazonses.com ~all`; the same query on the bare domain shows no SPF). So `send.<your-domain>` shows green, while the bare domain registered as a domain stays red and does nothing — leave it out. The from-address entry also shows red, since the table reports the SPF of the address's own domain; mail is relayed all the same.

The table cannot tell you that mail arrives; sending one does. Request a password reset on the web for an account's `@privaterelay.appleid.com` address (the admin user list shows it) and see it land in the inbox of that Apple ID. Opening the link is not needed, so the account is left as it was. Apple's rules are in [Configure private email relay service](https://developer.apple.com/help/account/capabilities/configure-private-email-relay-service/).

### 5. Supabase Dashboard: Authentication > Sign In / Providers > Apple

| Field                     | Value                                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Enable Sign in with Apple | ON                                                                                                                                |
| Client IDs                | `online.blindfoldchess.web,online.blindfoldchess.app` — the **Services ID first**, then the bundle ID, comma-separated, no spaces |
| Secret Key (for OAuth)    | The first JWT from `pnpm apple:client-secret` (below); after that, step 6 replaces it every week                                  |

The order of Client IDs matters: Supabase uses the first one for the redirect flow (web, Android), and accepts ID tokens issued to any of them (the iOS sheet's are issued to the bundle ID). With only the bundle ID listed, as the iOS app needed before, the web button fails at Apple with `invalid_client`.

The secret key is a JWT signed with the `.p8` key, and **Apple lets it live at most six months**. Generate it on your machine (the key never leaves it):

```bash
pnpm --filter web apple:client-secret --team <TEAM_ID> --key-id <KEY_ID> --services-id online.blindfoldchess.web --p8 ~/path/to/AuthKey_<KEY_ID>.p8
```

The script prints the JWT and its expiry date (180 days). Paste the JWT and save.

To put the JWT on the clipboard without showing it, do not pipe the command above as it is: `pnpm` prints a header naming the script on standard output, and it would be copied too. Silence it and keep only the last line (the expiry goes to standard error, so it still shows):

```bash
pnpm --silent --filter web apple:client-secret --team <TEAM_ID> --key-id <KEY_ID> --services-id online.blindfoldchess.web --p8 ~/path/to/AuthKey_<KEY_ID>.p8 | tail -n 1 | tr -d '\n' | pbcopy
pbpaste | cut -c1-3   # eyJ
```

Whether the save took effect can be read from outside, without a token:

```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "https://<reference-id>.supabase.co/auth/v1/authorize?provider=apple"
```

| Response                                                    | Meaning                                                                                |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `302` to `appleid.apple.com` with `client_id=<Services ID>` | Enabled, a secret is stored, and the Services ID is first in Client IDs                |
| `302` with `client_id=<bundle ID>`                          | The Client IDs are in the wrong order                                                  |
| `400`, body `missing OAuth secret`                          | Enabled, Secret Key empty — the state an iOS-only setup is in, and the iOS sheet works |
| `400`, provider not enabled                                 | The provider is off                                                                    |

This shows that a secret is stored, not that Apple accepts it; a web sign-in or a run of step 6 (which asks Apple before storing) shows that. Once a secret expires, Apple sign-in on the web and Android fails (the iOS sheet keeps working, since it does not use it), so it is never renewed by hand: [step 6](#6-automatic-secret-rotation-github-actions) replaces it every week.

The Redirect URLs need no Apple-specific entry: the web's `https://your-domain.com/**` and the app's `blindfold-chess://auth-callback` ([URL Configuration](#authentication--url-configuration)) cover it.

### 6. Automatic secret rotation (GitHub Actions)

`.github/workflows/rotate-apple-client-secret.yml` runs every Monday (and from the Actions tab with "Run workflow"). It signs a new 180-day secret, checks that Supabase's first Apple client ID is the Services ID and that Apple accepts the secret, and only then stores it through the Supabase Management API (`PATCH /v1/projects/{ref}/config/auth`, field `external_apple_secret`). The secret is never printed. Weekly rather than every few months, so that many runs in a row can fail before sign-in breaks.

**Supabase access token.** [Account > Access Tokens](https://supabase.com/dashboard/account/tokens) > Generate new token, name e.g. `github-apple-secret-rotation`, with no expiry (an expiring token would be one more thing to renew by hand). Make it a scoped token:

| Field           | Value                                                                    |
| --------------- | ------------------------------------------------------------------------ |
| Resource access | **Project**, the production project only                                 |
| Permissions     | **Auth Config**: Read-write, **Project Settings**: Read-write; no others |

The workflow calls two endpoints: reading the auth config needs Auth Config (Read), and updating it needs Auth Config (Read-write) **and** Project Settings (Read-write) together — there is no narrower permission for it (the table in Supabase's [Personal Access Tokens](https://supabase.com/docs/guides/platform/personal-access-tokens) guide lists what each permission unlocks). Project Settings (Read-write) also allows pausing and deleting that project, which is why the dashboard flags the token as high risk and why it lives only in the environment below. A scoped token starts with `sbp_fc`.

Scoped tokens were a public alpha in 2026-12. If the form offers only a name and an expiry, the account does not have them yet: the token is then a classic one, which can change every project of the account.

**GitHub environment.** Repository Settings > Environments > New environment `apple-secret-rotation`:

- Deployment branches and tags: **Selected branches** > add `main`. Only a workflow run from `main` can read the values, so a branch or pull request cannot.
- Leave "Required reviewers" off; the job runs unattended.

Then, in that environment:

| Kind     | Name                                | Value                                                             |
| -------- | ----------------------------------- | ----------------------------------------------------------------- |
| Secret   | `SUPABASE_ACCESS_TOKEN`             | The token above                                                   |
| Secret   | `APPLE_SIGN_IN_PRIVATE_KEY`         | The `.p8` file's contents, as is (several lines are fine)         |
| Secret   | `SENTRY_APPLE_ROTATION_CHECKIN_URL` | Optional but recommended: the cron monitor's check-in URL (below) |
| Variable | `APPLE_TEAM_ID`                     | Team ID                                                           |
| Variable | `APPLE_SIGN_IN_KEY_ID`              | Key ID                                                            |
| Variable | `APPLE_SERVICES_ID`                 | `online.blindfoldchess.web`                                       |
| Variable | `SUPABASE_PROJECT_REF`              | The production project's ref (`<reference-id>`, as in step 2)     |

The same with the GitHub CLI, which keeps the secret values off the screen (`<owner>/<repo>` is this repository):

```bash
R=<owner>/<repo>; E=apple-secret-rotation
echo '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' | gh api -X PUT "repos/$R/environments/$E" --input -
gh api -X POST "repos/$R/environments/$E/deployment-branch-policies" -f name=main -f type=branch
gh variable set APPLE_TEAM_ID --env $E --repo $R --body <TEAM_ID>
gh variable set APPLE_SIGN_IN_KEY_ID --env $E --repo $R --body <KEY_ID>
gh variable set APPLE_SERVICES_ID --env $E --repo $R --body online.blindfoldchess.web
gh variable set SUPABASE_PROJECT_REF --env $E --repo $R --body <reference-id>
gh secret set APPLE_SIGN_IN_PRIVATE_KEY --env $E --repo $R < ~/path/to/AuthKey_<KEY_ID>.p8
gh secret set SUPABASE_ACCESS_TOKEN --env $E --repo $R   # asks for the value; the paste is not echoed
gh secret set SENTRY_APPLE_ROTATION_CHECKIN_URL --env $E --repo $R --body "<check-in URL>"
```

`gh variable list --env $E --repo $R` and `gh secret list --env $E --repo $R` show what is registered (secrets by name only).

**Noticing a run that never happened.** GitHub emails the workflow's last editor when a run fails, but a scheduled tick can also be dropped under load, and scheduled workflows are disabled after 60 days without repository activity; neither leaves a failed run behind. A Sentry cron monitor alerts on a missing run too: Sentry > Crons > Add Monitor, slug e.g. `rotate-apple-client-secret`, schedule crontab `23 4 * * 1` (UTC), check-in margin a few hours, and alert after 2 consecutive failures or misses. Its setup page shows a check-in URL of the form `https://<host>/api/<project-id>/cron/<monitor-slug>/<public-key>/`; store that, without a query string, as `SENTRY_APPLE_ROTATION_CHECKIN_URL`. The workflow reports start, success and failure to it, and skips it when the secret is unset. The URL can also be put together from the project's DSN `https://<public-key>@<host>/<project-id>` (Project Settings > Client Keys); the public key is the one the browser SDK already ships, so the URL is kept as a secret only to keep strangers from sending check-ins. A new monitor stays quiet until its first check-in arrives. An issue it opens reaches people through the project's alert rules, so check that one of them covers it.

**First run.** After merging to `main`: Actions > Rotate Apple client secret > Run workflow. A green run prints the new expiry date; Supabase's Apple provider then holds a secret the workflow signed.

The same rotation can be run by hand from a machine with the values exported: `pnpm --filter web apple:rotate-client-secret`.

### 7. Vercel environment variables (Production)

| Variable                            | Value                                                       | Used for                                                                                   |
| ----------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `APPLE_TEAM_ID`                     | Team ID                                                     | Talking to Apple's token API (revocation, token exchange)                                  |
| `APPLE_SIGN_IN_KEY_ID`              | Key ID                                                      | 〃                                                                                         |
| `APPLE_SIGN_IN_PRIVATE_KEY`         | The `.p8` file's contents (newlines may be written as `\n`) | 〃 (sensitive: mark it so in Vercel)                                                       |
| `APPLE_SERVICES_ID`                 | `online.blindfoldchess.web`                                 | 〃, for tokens from the web and Android                                                    |
| `NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED` | `true` once steps 1–6 work                                  | Shows the Apple button on sign-in / sign-up and "Add an Apple account" on the account page |

`APPLE_SIGN_IN_PRIVATE_KEY` is the whole file, from the `-----BEGIN PRIVATE KEY-----` line to the `-----END PRIVATE KEY-----` line: the value is parsed as PEM, and without those two lines it is not a key. `pbcopy < ~/path/to/AuthKey_<KEY_ID>.p8` puts exactly that on the clipboard. The GitHub secret of the same name in step 6 holds the same text.

The first four are server-only and are read at request time. `NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED` is baked in at build time, so redeploy after setting it. Set the first four before (or together with) the flag, so that every Apple sign-in from then on keeps the token deletion needs. Signing in after the variables are set is also how an existing Apple user's token gets stored.

### 8. Mobile app

- iOS: nothing to set; the sheet is always offered.
- Android: add `apple` to `EXPO_PUBLIC_OAUTH_PROVIDERS` (`google,apple`) in the EAS environment and build again, once the web's Apple sign-in works (it uses the same Services ID). See `apps/mobile/README.md`.

### 9. Verify

1. Web: sign in with Apple on `/sign-in`, both with "Share My Email" and "Hide My Email". The first sign-in leads to username setup, as Google's does.
2. Database: a row for the user appears in `apple_refresh_tokens` (only after step 7's variables are set).
3. Account page: "Add an Apple account" from a Google or email account; then "Remove" it. The removal also revokes that Apple account's tokens.
4. iOS app: sign in with the sheet using an Apple ID that signed up on the web — the same account opens.
5. Delete a test account made with Apple: in the Apple ID settings (Sign-In & Security > Sign in with Apple) the app disappears from the list.

### Order for a first rollout

The steps above are grouped by where they are done. When the iOS app already offers the sheet and the web does not offer Apple yet, do them in this order, so that nothing users can reach is half set up:

1. Apple Developer (steps 1–4).
2. Supabase Apple provider (step 5). Then sign in from the iOS app: this changes the provider the app depends on, so check it before going on.
3. Vercel: the four server variables of step 7, without `NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED`.
4. Rotation (step 6): token, GitHub environment, Sentry monitor.
5. Merge and deploy. The `apple_refresh_tokens` table arrives with the deployment's migration.
6. Run the rotation workflow by hand; it must end green and check in at Sentry.
7. Sign in from the iOS app again: a row appears in `apple_refresh_tokens`. An account that signed in before step 5 has no row until it does.
8. Set `NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED=true`, redeploy, and go through step 9.

Keep the time between 5 and 8 short: in between, the account page counts Apple as a web login method while the sign-in page shows no Apple button.

Things that look wrong along the way and are not:

- A user who chose "Hide My Email" has an `@privaterelay.appleid.com` address. That is the address; Apple forwards mail sent to it (step 4).
- Before step 5 is deployed, the admin user list shows an Apple user's signup method as Unknown.

What can be checked without opening the Apple developer portal: the App Store Connect API lists the team's identifiers (`GET /v1/bundleIds?include=bundleIdCapabilities`) — the App ID with its `APPLE_ID_AUTH` capability, and the Services ID as an entry with `platform: SERVICES` — but not a Services ID's domains and return URLs, keys, or email sources. A Return URL can be probed instead: `https://appleid.apple.com/auth/authorize?client_id=<Services ID>&redirect_uri=<URL>&response_type=code&response_mode=form_post&scope=name%20email` answers 200 for a registered URL and 403 for any other. Email sources can only be read in the portal.

### Local development

`config.toml` keeps Apple disabled: Apple does not accept `127.0.0.1` or `localhost` as a Return URL, so the hosted flow cannot complete against the local stack. The web button stays hidden unless `NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED=true`. Test Apple on a Preview or production deployment.

> **Note:** App Store Review Guideline 4.8 requires Sign in with Apple in the iOS app because it offers Google sign-in.
