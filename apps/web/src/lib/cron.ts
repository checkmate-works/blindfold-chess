import { NextResponse } from 'next/server';

import { timingSafeEqual } from 'node:crypto';

import { captureError } from '@/lib/sentry/capture-error';

/**
 * Verify a Vercel Cron request's `Bearer ${CRON_SECRET}` header.
 *
 * Returns an error `NextResponse` when authentication fails, or `null` when
 * the request is authorized.
 *
 * The compare is timing-safe so a remote attacker cannot brute-force the
 * secret one byte at a time. When `CRON_SECRET` is unset this returns 500
 * (not 401) so the misconfig is loud, rather than silently authenticating a
 * request whose header is the literal string `"Bearer undefined"`.
 */
function requireCronAuth(request: Request): NextResponse | null {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const a = Buffer.from(authHeader);
  const b = Buffer.from(`Bearer ${cronSecret}`);
  // timingSafeEqual throws on unequal-length inputs — short-circuit first.
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return null;
}

/**
 * Answer a cron request: refuse one without the `CRON_SECRET` bearer token,
 * then run the job body, funnelling any thrown error to `console.error` +
 * Sentry and a generic 500 JSON response. `label` prefixes the log line.
 *
 * The check is part of running the job so that a new route cannot be written
 * without it.
 */
export async function runCronJob(
  request: Request,
  label: string,
  job: () => Promise<NextResponse>
): Promise<NextResponse> {
  const authError = requireCronAuth(request);
  if (authError) return authError;

  try {
    return await job();
  } catch (error) {
    captureError(error, `${label} failed`);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
