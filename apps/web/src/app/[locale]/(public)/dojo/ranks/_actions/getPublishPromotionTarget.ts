'use server';

import { publishPromotionTarget } from '@blindfold-chess/features/dojo-journey';

import { getOptionalUser, userHasProfile } from '@/lib/auth';
import type { RankSlug } from '@/lib/db/data/ranks';
import { getAchievedSlugsForUser } from '@/lib/dojo/rank-queries';
import type { GuestPromotionQualification } from '@/lib/games/guest-promotion';

/**
 * The rank the caller would earn by publishing THIS game right now — or
 * `null` if publishing it would not promote them.
 *
 * The caller (`PublishNudgeBanner`, through `usePromotionTarget`) classifies
 * the game client-side (it is the only side that knows the game, which lives
 * in localStorage until publish) and passes the
 * requirement tier it satisfies; this action contributes the half only the
 * server knows — which of those ranks the user has not earned yet. What
 * follows from the two is `publishPromotionTarget`, shared with the app.
 *
 * Null for anonymous and provisional users: `publishGameAction` records
 * those games with no author, so no rank could be granted and promising one
 * would be a lie.
 */
export async function getPublishPromotionTarget(
  qualification: GuestPromotionQualification
): Promise<RankSlug | null> {
  if (qualification !== '1kyu' && qualification !== '1dan') return null;

  const user = await getOptionalUser();
  if (!user) return null;
  if (!(await userHasProfile(user.id))) return null;

  const achieved = await getAchievedSlugsForUser(user.id);
  return publishPromotionTarget(qualification, (rank) => achieved.has(rank));
}
