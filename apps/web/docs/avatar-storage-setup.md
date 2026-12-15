# Avatar Storage Setup

Profile avatar images are stored in Supabase Storage using a dedicated `avatars` bucket. Avatars are publicly readable through their URLs. Every upload, replacement and removal goes through the web app's API with the service-role client, so client roles hold no policy on the bucket.

## Prerequisites

- Supabase project with Auth enabled (see [authentication-setup.md](authentication-setup.md))

## Setup

### 1. Apply Storage Configuration

`drizzle/supabase/storage_setup.sql` creates the `avatars` bucket and drops the policies earlier deployments installed on it. It is automatically applied by `pnpm db:run-migrate` in Supabase environments during deployment.

The SQL creates the **`avatars` bucket** (public): avatar URLs are accessible without authentication. It creates no policy on `storage.objects` for the bucket; why each one was withdrawn is in the SQL comments.

### 2. Verify

**Verification checklist:**

- Check Supabase Dashboard > **Storage** for the `avatars` bucket
- Verify the bucket is set to **Public**
- Verify no policy on `storage.objects` names the `avatars` bucket (Supabase Dashboard > **Authentication** > **Policies** > `storage.objects`)

## Idempotency

The SQL is convergent-idempotent — safe to run multiple times. Re-running will update the bucket settings and drop withdrawn policies, correcting any drift.

## Environment Variables

Storage itself needs no new environment variables. Avatar storage uses the existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

Checking each upload with Amazon Rekognition before it is stored needs `AVATAR_CHECK_AWS_ROLE_ARN` and `AVATAR_CHECK_AWS_REGION`, set in Vercel's Production environment only: see [environment-variables.md](environment-variables.md), Avatar Image Check. If production lacks either, avatars are stored unchecked and the app's leaderboards do not show them. Local development and Preview deployments need neither: a stub answers there instead of AWS.
