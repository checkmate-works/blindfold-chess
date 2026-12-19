import { NextResponse } from 'next/server';

import { checkUncheckedPostTexts } from '@/lib/content/check-unchecked-post-texts';
import { requireCronAuth, runCronJob } from '@/lib/cron';
import { checkUncheckedBios } from '@/lib/users/check-unchecked-bios';

/**
 * Vercel Cron entrypoint for the text check of members' texts that have no
 * verdict for their current content: posts first (new, edited, or written
 * before the check existed), then profile bios. Every ten minutes; each job
 * judges a bounded batch and records a verdict, never deleting anything —
 * `checkUncheckedPostTexts` has the reasoning, and `checkUncheckedBios` why
 * bios come second. Both spend the one daily budget, so the bios share a run
 * rather than having a cron of their own.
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
    const bios = await checkUncheckedBios();
    return NextResponse.json({
      message: 'Post text check completed',
      ...report,
      bios,
    });
  });
}
