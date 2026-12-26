import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';

import { resolveHighestAchievedSlug } from './rank-progression';
import { getAchievedSlugsForUser } from './rank-queries';

/** The highest rank the user holds, or `null` for none. */
export async function getHighestRank(userId: string): Promise<RankSlug | null> {
  return resolveHighestAchievedSlug(await getAchievedSlugsForUser(userId));
}
