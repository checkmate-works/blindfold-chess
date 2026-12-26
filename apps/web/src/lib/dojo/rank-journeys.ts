import { type RankJourney, buildRankJourney } from '@blindfold-chess/features/dojo-journey';
import { EARNED_RANK_SLUGS, type RankSlug } from '@blindfold-chess/features/dojo-ranks';

import { getHighestRank } from './highest-rank';
import { getJourneyInput } from './journey-input';

/**
 * A signed-in player's journey through every rank, in ladder order, from the
 * input the dojo reads (`getJourneyInput`), with the highest rank they hold.
 */
export async function getRankJourneys(
  userId: string
): Promise<{ highest: RankSlug | null; journeys: RankJourney[] }> {
  const highest = await getHighestRank(userId);
  const input = await getJourneyInput(userId, highest ?? undefined);
  return { highest, journeys: EARNED_RANK_SLUGS.map((rank) => buildRankJourney(rank, input)) };
}
