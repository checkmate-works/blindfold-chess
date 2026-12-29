import { NextResponse } from 'next/server';

import { checkUncheckedArticleTexts } from '@/lib/content/check-unchecked-article-texts';
import { checkUncheckedChunkEditRequestTexts } from '@/lib/content/check-unchecked-chunk-edit-request-texts';
import { checkUncheckedChunkTexts } from '@/lib/content/check-unchecked-chunk-texts';
import { checkUncheckedGameCommentTexts } from '@/lib/content/check-unchecked-game-comment-texts';
import { checkUncheckedGameTexts } from '@/lib/content/check-unchecked-game-texts';
import { checkUncheckedPositionEditRequestTexts } from '@/lib/content/check-unchecked-position-edit-request-texts';
import { checkUncheckedPostTexts } from '@/lib/content/check-unchecked-post-texts';
import { checkUncheckedProblemRevisionTexts } from '@/lib/content/check-unchecked-problem-revision-texts';
import { checkUncheckedProblemTexts } from '@/lib/content/check-unchecked-problem-texts';
import { runCronJob } from '@/lib/cron';
import { checkUncheckedBios } from '@/lib/users/check-unchecked-bios';

/**
 * Vercel Cron entrypoint for the text check of members' texts that have no
 * verdict for their current content (new, edited, or written before the
 * check existed). Each job judges a bounded batch and records a verdict,
 * never deleting anything — `checkUncheckedPostTexts` has the reasoning, and
 * each other job's TSDoc what differs for its texts. Games, game comments,
 * chunks, chunk edit requests, problems, the rows of a problem's edit
 * history, the edit requests for a problem and member articles are also judged right after they are written;
 * for them this run picks up what that after-response check could not judge,
 * and it alone judges the edit history written before that check existed. The
 * jobs spend one daily budget, so they share a run rather than having a cron
 * each, and they run in the order in which a spent budget should leave them
 * waiting: posts are written most often, a game is published far less often,
 * a comment is left on a published game, chunks, the edit requests on them
 * and problems are rarer still and as short, a row of a problem's edit
 * history is written as rarely and is about as short (it comes right after
 * the problems, so that their current text goes first), the comment of an
 * edit request for a problem is rarer and shorter still, a member article is
 * the rarest and by far the most expensive (up to about 51 units where the
 * others cost one or two, so it must not take the budget from them), and a
 * bio rarely changes.
 *
 * A thin shim: auth and the error funnel both come from `@/lib/cron`.
 * `runCronJob` compares `CRON_SECRET` in constant time and answers 500
 * when the secret is unset, so a misconfiguration is loud instead of
 * authenticating the literal header `Bearer undefined`.
 */
export async function GET(request: Request): Promise<NextResponse> {
  return runCronJob(request, 'Post text check', async () => {
    const report = await checkUncheckedPostTexts();
    const games = await checkUncheckedGameTexts();
    const gameComments = await checkUncheckedGameCommentTexts();
    const chunks = await checkUncheckedChunkTexts();
    const chunkEditRequests = await checkUncheckedChunkEditRequestTexts();
    const problems = await checkUncheckedProblemTexts();
    const problemRevisions = await checkUncheckedProblemRevisionTexts();
    const positionEditRequests = await checkUncheckedPositionEditRequestTexts();
    const articles = await checkUncheckedArticleTexts();
    const bios = await checkUncheckedBios();
    return NextResponse.json({
      message: 'Post text check completed',
      ...report,
      games,
      gameComments,
      chunks,
      chunkEditRequests,
      problems,
      problemRevisions,
      positionEditRequests,
      articles,
      bios,
    });
  });
}
