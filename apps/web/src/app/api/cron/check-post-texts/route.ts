import { NextResponse } from 'next/server';

import { checkUncheckedGameCommentTexts } from '@/lib/content/check-unchecked-game-comment-texts';
import { checkUncheckedGameTexts } from '@/lib/content/check-unchecked-game-texts';
import { checkUncheckedPostTexts } from '@/lib/content/check-unchecked-post-texts';
import { requireCronAuth, runCronJob } from '@/lib/cron';
import { checkUncheckedBios } from '@/lib/users/check-unchecked-bios';

/**
 * Vercel Cron entrypoint for the text check of members' texts that have no
 * verdict for their current content: posts first (new, edited, or written
 * before the check existed), then the titles and descriptions of published
 * games, then the comments on published games, then profile bios. Every ten
 * minutes; each job judges a bounded batch and records a verdict, never
 * deleting anything — `checkUncheckedPostTexts` has the reasoning,
 * `checkUncheckedGameTexts`, `checkUncheckedGameCommentTexts` and
 * `checkUncheckedBios` what differs for their texts. Games and comments are
 * also judged one at a time right after they are written; for them this run
 * picks up what that after-response check could not judge. All four spend
 * the one daily budget, so they share a run rather than having a cron each,
 * and the order is the order in which a spent budget leaves them waiting:
 * posts are written most often, a game is published far less often, a
 * comment is left on a published game, and a bio rarely changes.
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
    const games = await checkUncheckedGameTexts();
    const gameComments = await checkUncheckedGameCommentTexts();
    const bios = await checkUncheckedBios();
    return NextResponse.json({
      message: 'Post text check completed',
      ...report,
      games,
      gameComments,
      bios,
    });
  });
}
