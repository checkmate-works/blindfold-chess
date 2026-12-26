# Resend SMTP Setup (Supabase Auth)

This guide covers configuring [Resend](https://resend.com/) as the custom SMTP provider for Supabase Auth in production. Once configured, all authentication emails (signup confirmation, password reset, email change) are sent through Resend instead of Supabase's built-in email service.

> **Note:** This guide is for **production** (Supabase Dashboard) configuration only. For local development, Supabase uses [Inbucket](http://127.0.0.1:55324) to capture emails — no SMTP setup is needed.

## Prerequisites

- A [Resend](https://resend.com/) account
- A verified domain in Resend (required to send emails from your own domain)
- Access to your domain's DNS settings (for SPF, DKIM, DMARC records)
- Access to the [Supabase Dashboard](https://supabase.com/dashboard) for your project

## 1. Verify Your Domain in Resend

> **⚠️ Domain verification is mandatory.** You must verify your domain at [resend.com/domains](https://resend.com/domains) **before** Supabase Auth can send any emails through Resend. Without a verified domain, all authentication emails (signup confirmation, password reset, email change) will fail with **500 errors**. Do not skip this step.

Resend's dashboard walks you through the required DNS records (SPF, DKIM, DMARC). Follow the on-screen instructions to add them in your DNS provider (e.g., Cloudflare, Route 53, Vercel Domains) and click **Verify** in Resend. DNS propagation may take a few minutes to 48 hours.

> **Tip:** If you are already using Resend for the contact form (see [environment-variables.md](environment-variables.md#contact-form-email-optional)), your domain may already be verified. You can use the same domain for both the contact form API and SMTP.

## 2. Configure SMTP in Supabase Dashboard

Use the official [Resend integration for Supabase](https://supabase.com/partners/integrations/resend) to connect the two services. This automatically configures SMTP settings for your Supabase project.

1. Go to [resend.com/settings/integrations](https://resend.com/settings/integrations)
2. Find the **Supabase** integration and click **Install**
3. Follow the on-screen instructions to connect your Supabase project

> **Note:** The SMTP Password shown in Supabase Dashboard is actually your Resend API key (the `re_` prefixed string). After saving, the password field appears blank on page reload — this is a security feature of the Supabase Dashboard, not a bug. The value IS saved.

> **Tip:** For details on maximizing email deliverability, see the Resend blog post: [How to configure Supabase to send emails from your domain](https://resend.com/blog/how-to-configure-supabase-to-send-emails-from-your-domain).

## 3. Set Up Email Templates

The email templates defined in the local `config.toml` (under `[auth.email.template.*]`) and the HTML files in `supabase/templates/` are **only used for local development**. They do **not** automatically sync to the production Supabase project: `pnpm --filter web email:push` sends them, on the first setup and again after every change to a subject or a template.

It covers three emails, which the Dashboard lists under **Authentication** > **Email** > **Templates**:

| Template type            | Local file                             |
| ------------------------ | -------------------------------------- |
| **Confirm signup**       | `supabase/templates/confirmation.html` |
| **Reset password**       | `supabase/templates/recovery.html`     |
| **Change email address** | `supabase/templates/email_change.html` |

1. Create a [personal access token](https://supabase.com/dashboard/account/tokens) with a short expiry. If the form offers scopes, limit it to the production project with **Auth Config**: Read-write and **Project Settings**: Read-write (updating the auth config needs both; the dry run alone needs only Auth Config: Read). Revoke it when you are done.
2. Put the token and the production project ref (the subdomain of its Supabase URL) in the environment. `read -s` keeps the token out of the shell history:

   ```bash
   read -rs SUPABASE_ACCESS_TOKEN && export SUPABASE_ACCESS_TOKEN
   export SUPABASE_PROJECT_REF=<reference-id>
   ```

3. Dry run. It prints the subjects and bodies that differ and writes nothing:

   ```bash
   pnpm --filter web email:push
   ```

4. If the differences are the ones you expect, send them. Only the three subjects and three bodies are written, and the command fails unless production then returns exactly what was sent:

   ```bash
   pnpm --filter web email:push --apply
   ```

> **⚠️ Do not use `supabase config push` for this.** It replaces the whole hosted auth config with `config.toml`, including local-only values such as `site_url = "http://chess.localhost:3100"` and the redirect allow list, which breaks production sign-in and the links in these emails.

All three links have the form `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=...` rather than `{{ .ConfirmationURL }}`. `ConfirmationURL` comes back as a PKCE `?code=`, which only the browser that started the flow can exchange, so a link opened on another device (a phone's mail app) would fail. `token_hash` is verified by `/auth/callback` on any device.

Opening a link does not use it: `/auth/callback` keeps the token in a cookie and shows `/email-link`, and the token is verified when the visitor presses that page's button (why: `src/lib/users/email-link.ts`). A recovery email still built from `{{ .ConfirmationURL }}` works through the same page, but only in the browser that asked for it. To check which template production sends, look at the Auth logs after a reset: a `GET /verify` followed by a `/token` call with `grant_type=pkce` means the production template is still the default.

The confirmation email for a sign-up started in the mobile app also shows the 6-digit `{{ .Token }}`, which the app verifies itself to finish sign-up without leaving it. The mobile sign-up API sets `signup_client` in the user metadata, and the template shows the code only under `{{ if .Data.signup_client }}`, so web sign-ups get the link alone. Until the production template has that block, app users get no code and have to confirm with the link.

## 4. Testing and Verification

After completing the setup:

1. **Test signup confirmation**: Create a new account using email/password on your production site. Check that the confirmation email arrives with the correct branding and subject line.

2. **Test password reset**: Use the "Forgot password" flow. Verify the reset email arrives and its link (`/auth/callback?type=recovery`) lands on `/reset-password`. "Change password" on the signed-in account page (`/mypage/account`) sends the same email.

3. **Test email change**: Change your email address on the account page (`/mypage/account`). Verify a confirmation email arrives at **both** the current and the new address, that the first link opened shows "open the other one too", and that the address changes once both have been opened.

4. **Check email deliverability**:
   - Verify emails are not landing in spam folders
   - Check the Resend dashboard ([resend.com/emails](https://resend.com/emails)) for delivery status and any bounce/complaint reports
   - Use [mail-tester.com](https://www.mail-tester.com/) to check your email score (SPF, DKIM, DMARC alignment)

5. **Monitor rate limits**: The Supabase `config.toml` sets `email_sent` in `[auth.rate_limit]` for local development. In production, rate limits are configured in the Supabase Dashboard under **Authentication** > **Rate Limits**. Ensure the production limit is appropriate for your expected traffic.

### Troubleshooting

| Issue                           | Possible cause                                    | Solution                                               |
| ------------------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| Emails not arriving             | Sender domain not verified in Resend              | Check domain verification status at resend.com/domains |
| Emails landing in spam          | Missing or incorrect DNS records (SPF/DKIM/DMARC) | Re-verify DNS records in Resend dashboard              |
| "Invalid sender" error          | Sender email domain doesn't match verified domain | Update sender email to use verified domain             |
| Template variables not rendered | Template variables modified or missing            | Run `pnpm --filter web email:push` and check the diff  |
