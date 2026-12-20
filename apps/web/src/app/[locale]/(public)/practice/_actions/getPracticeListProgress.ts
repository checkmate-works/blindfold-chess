'use server';

import type { PracticeProgress, RankJourney } from '@blindfold-chess/features/dojo-journey';
import { buildRankJourney, practiceProgress } from '@blindfold-chess/features/dojo-journey';
import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';
import { EARNED_RANK_SLUGS, rankForPracticeMenuType } from '@blindfold-chess/features/dojo-ranks';

import { getOptionalUser } from '@/lib/auth';
import { getJourneyInput } from '@/lib/dojo/journey-input';
import { resolveHighestAchievedSlug } from '@/lib/dojo/rank-progression';
import { getAchievedSlugsForUser } from '@/lib/dojo/rank-queries';
import type { PracticeMenuType } from '@/lib/practice/registry';
import { PRACTICE_MENU_TYPES } from '@/lib/practice/registry';

/** What the practice list shows of the signed-in viewer. */
export type PracticeListProgress = {
  /** The highest rank they hold, or `null` for none. */
  readonly highest: RankSlug | null;
  /**
   * How far each practice is through its rank's practice stage; a practice
   * whose rank asks for no challenge of it (or that belongs to no rank, or
   * to mukyu) is absent.
   */
  readonly progress: Partial<Record<PracticeMenuType, PracticeProgress>>;
};

/**
 * The signed-in viewer's rank and practice progress for the practice list's
 * cards and rank sheet, or `null` for a guest.
 *
 * @description
 * Called from the browser after hydration, so the list itself stays a static
 * page that reads nothing about its viewer. The progress is counted from each
 * rank's journey, built from the same input the dojo reads
 * (`getJourneyInput`), so a card agrees with the rank's "Practice n / N".
 * A guest has nothing here: their tries are kept by the app on the device,
 * and the web keeps none.
 */
export async function getPracticeListProgress(): Promise<PracticeListProgress | null> {
  const user = await getOptionalUser();
  if (!user) return null;

  const highest = resolveHighestAchievedSlug(await getAchievedSlugsForUser(user.id)) ?? undefined;
  const input = await getJourneyInput(user.id, highest);
  const journeys = new Map<RankSlug, RankJourney>(
    EARNED_RANK_SLUGS.map((rank) => [rank, buildRankJourney(rank, input)])
  );

  const progress: Partial<Record<PracticeMenuType, PracticeProgress>> = {};
  for (const menuType of PRACTICE_MENU_TYPES) {
    const rank = rankForPracticeMenuType(menuType);
    const journey = rank === undefined ? undefined : journeys.get(rank);
    const counted = journey && practiceProgress(journey, menuType);
    if (counted) progress[menuType] = counted;
  }
  return { highest: highest ?? null, progress };
}
