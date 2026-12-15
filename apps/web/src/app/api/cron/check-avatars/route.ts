import { NextResponse } from 'next/server';

import { requireCronAuth, runCronJob } from '@/lib/cron';
import { checkUncheckedAvatars } from '@/lib/users/check-unchecked-avatars';

/**
 * Vercel Cron entrypoint for the avatar content check of avatars stored
 * without one (uploaded before the check existed, or while it was not
 * configured). Hourly; each run judges a bounded batch and records a verdict,
 * never deleting an avatar — `checkUncheckedAvatars` has the reasoning.
 *
 * A thin shim: auth and the error funnel both come from `@/lib/cron`.
 * `requireCronAuth` compares `CRON_SECRET` in constant time and answers 500
 * when the secret is unset, so a misconfiguration is loud instead of
 * authenticating the literal header `Bearer undefined`.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const authError = requireCronAuth(request);
  if (authError) return authError;

  return runCronJob('Avatar check', async () => {
    const report = await checkUncheckedAvatars();
    return NextResponse.json({
      message: 'Avatar check completed',
      ...report,
    });
  });
}
