/**
 * The input the web's dojo builds each rank's journey from
 * (`buildRankJourney` in `@blindfold-chess/features/dojo-journey`): the
 * same record the mobile app reads through `GET /api/mobile/v1/dojo`, so a
 * rank's stages and requirements read the same in both apps for one
 * account.
 *
 * @description
 * A signed-in player's input is the server's record: the completed step keys
 * (`dojo_step_completions`: guide pages read in either app — the web's
 * through `markGuidePageRead` in `./guide-reading` — exam problems passed,
 * AI-game wins graded) and the best score on every challenge
 * leaderboard (`challenge_best_scores`). A signed-out visitor has no record
 * on the web, so every stage starts at zero; the app keeps a guest's marks
 * on the device, which the web has no counterpart of.
 *
 * `attemptedChallenges` is always empty here. In the app it holds the
 * challenges finished while signed out on that device; a signed-in
 * player's tried challenges already show as best-score rows.
 */
import enMessages from '@/messages/en.json';
import { type JourneyInput } from '@blindfold-chess/features/dojo-journey';
import { type RankSlug, isRankSlug } from '@blindfold-chess/features/dojo-ranks';
import { eq } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { challengeBestScores } from '@/lib/db/schema';
import { getRankGuide } from '@/lib/guides';

import { getCompletedSteps } from './step-completions';

export type ChallengeBestScoreRow = {
  menuType: string;
  leaderboardKey: string;
  score: number;
};

/**
 * Pages per guide, from the English copy: every language has the same pages
 * (the dictionaries share their key sets), and one count for all languages
 * keeps a `guide:<rank>:<page>` key meaning the same page whatever language
 * it was read in. The app counts the same pages from its bundled copy of
 * these guides. A chaptered guide counts every chapter's pages in order.
 */
export const GUIDE_PAGE_COUNTS: Readonly<Partial<Record<RankSlug, number>>> = Object.fromEntries(
  Object.keys(enMessages.guides.pages).flatMap((rank) => {
    if (!isRankSlug(rank)) return [];
    const guide = getRankGuide(enMessages.guides.pages as Record<string, unknown>, rank);
    if (!guide) return [];
    const pages =
      guide.format === 'flat'
        ? guide.pages.length
        : guide.chapters.reduce((sum, chapter) => sum + chapter.pages.length, 0);
    return [[rank, pages]];
  })
);

/** The user's best score on every challenge leaderboard they have finished. */
export async function getChallengeBestScores(userId: string): Promise<ChallengeBestScoreRow[]> {
  return db
    .select({
      menuType: challengeBestScores.menuType,
      leaderboardKey: challengeBestScores.leaderboardKey,
      score: challengeBestScores.score,
    })
    .from(challengeBestScores)
    .where(eq(challengeBestScores.userId, userId));
}

/**
 * The journey input for the viewer: their record when `userId` is set,
 * an empty one (only the guide page counts) when signed out.
 */
export async function getJourneyInput(
  userId: string | undefined,
  highest: RankSlug | undefined
): Promise<JourneyInput> {
  const [completedSteps, bestScores] = userId
    ? await Promise.all([getCompletedSteps(userId), getChallengeBestScores(userId)])
    : [[], []];
  return {
    highest,
    completedSteps: new Set(completedSteps),
    attemptedChallenges: new Set(),
    bestScores,
    guidePageCounts: GUIDE_PAGE_COUNTS,
  };
}
