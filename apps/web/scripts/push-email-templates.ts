/**
 * Compares the auth email templates in this repository with the hosted
 * Supabase project, and with `--apply` sends them there.
 *
 *   pnpm --filter web email:push            # dry run: prints what differs
 *   pnpm --filter web email:push --apply    # writes, then reads back
 *
 * Reads SUPABASE_ACCESS_TOKEN (a personal access token) and
 * SUPABASE_PROJECT_REF. How to make the token: `docs/resend-smtp-setup.md`.
 *
 * `--apply` sends the three subjects and three bodies and nothing else; the
 * endpoint leaves the fields a request does not name as they are. That is why
 * this exists beside `supabase config push`, which replaces the hosted auth
 * config with all of `config.toml`, local-only `site_url` and redirect URLs
 * included.
 *
 * Only those six fields of the response are ever printed: the rest of the
 * auth config holds credentials (SMTP, OAuth providers).
 *
 * Run with `apps/web` as the working directory (`pnpm --filter web` does
 * that): the paths below are relative to it. Exit codes: 0 done (a dry run
 * that finds differences included), 1 a failure or a read-back mismatch.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { createFetchWithTimeout } from '../src/lib/http/fetch-with-timeout';
import {
  type AuthEmailPayload,
  buildAuthEmailPayload,
  describeDifference,
  diffAuthEmails,
} from '../src/lib/supabase/auth-email-templates';

const REQUIRED = ['SUPABASE_ACCESS_TOKEN', 'SUPABASE_PROJECT_REF'] as const;
const REQUEST_TIMEOUT_MS = 15_000;

const fetchWithTimeout = createFetchWithTimeout(REQUEST_TIMEOUT_MS);

async function requestAuthConfig(patch?: AuthEmailPayload): Promise<Record<string, unknown>> {
  const ref = encodeURIComponent(process.env.SUPABASE_PROJECT_REF!.trim());
  const method = patch ? 'PATCH' : 'GET';
  const response = await fetchWithTimeout(
    `https://api.supabase.com/v1/projects/${ref}/config/auth`,
    {
      method,
      headers: {
        authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN!.trim()}`,
        ...(patch && { 'content-type': 'application/json' }),
      },
      body: patch && JSON.stringify(patch),
    }
  );
  if (!response.ok) {
    throw new Error(
      `${method} of the Supabase auth config failed (HTTP ${response.status}). ` +
        'Check SUPABASE_PROJECT_REF, and the permissions of SUPABASE_ACCESS_TOKEN.'
    );
  }
  return (await response.json()) as Record<string, unknown>;
}

async function main(): Promise<void> {
  const { apply } = parseArgs({ options: { apply: { type: 'boolean', default: false } } }).values;

  const missing = REQUIRED.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) throw new Error(`Missing: ${missing.join(', ')}`);

  const local = buildAuthEmailPayload(readFileSync('./supabase/config.toml', 'utf8'), (file) =>
    readFileSync(file, 'utf8')
  );

  const differences = diffAuthEmails(local, await requestAuthConfig());
  if (differences.length === 0) {
    console.log('Production already has these subjects and templates. Nothing to send.');
    return;
  }
  console.log(differences.map(describeDifference).join('\n\n'));
  console.log(`\n${differences.length} of ${Object.keys(local).length} fields differ.`);

  if (!apply) {
    console.log('Dry run: nothing was written. Run again with --apply to update production.');
    return;
  }

  await requestAuthConfig(local);
  const remaining = diffAuthEmails(local, await requestAuthConfig());
  if (remaining.length > 0) {
    throw new Error(
      `Sent, but production does not hold what was sent:\n\n${remaining.map(describeDifference).join('\n\n')}`
    );
  }
  console.log('Updated production, and read back the same values.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
