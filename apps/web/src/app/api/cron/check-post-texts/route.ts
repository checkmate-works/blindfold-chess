import { NextResponse } from 'next/server';

import { checkUncheckedPostTexts } from '@/lib/content/check-unchecked-post-texts';
import { requireCronAuth, runCronJob } from '@/lib/cron';

/**
 * Vercel Cron entrypoint for the text check of posts whose current text has
 * no verdict (new posts, edited posts, and posts written before the check
 * existed). Every ten minutes; each run judges a bounded batch and records a
 * verdict, never deleting a post — `checkUncheckedPostTexts` has the
 * reasoning.
 *
 * A thin shim: auth and the error funnel both come from `@/lib/cron`.
 * `requireCronAuth` compares `CRON_SECRET` in constant time and answers 500
 * when the secret is unset, so a misconfiguration is loud instead of
 * authenticating the literal header `Bearer undefined`.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const authError = requireCronAuth(request);
  if (authError) return authError;

  return runCronJob('Post text check', async () => {
    const report = await checkUncheckedPostTexts();
    return NextResponse.json({
      message: 'Post text check completed',
      ...report,
    });
  });
}
