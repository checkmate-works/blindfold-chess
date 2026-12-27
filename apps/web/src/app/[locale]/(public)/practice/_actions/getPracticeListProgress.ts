'use server';

import type { PracticeProgress, StageCount } from '@blindfold-chess/features/dojo-journey';
import { currentStageCount, practiceProgress } from '@blindfold-chess/features/dojo-journey';
import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';
import { nextRankSlug, rankForPracticeMenuType } from '@blindfold-chess/features/dojo-ranks';

import { getOptionalUser } from '@/lib/auth';
import { getRankJourneys } from '@/lib/dojo/rank-journeys';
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
  /**
   * The stage in progress of the rank to aim for, for the dojo's row over
   * the list; `null` when none is left (the last rank is held, or every step
   * of the next one is done and it is not granted yet).
   */
  readonly nextStage: StageCount | null;
};

/**
 * The signed-in viewer's rank and practice progress for the practice list's
 * cards, its rank sheet and the dojo's row over it, or `null` for a guest.
 *
 * @description
 * Called from the browser after hydration, so the list itself stays a static
 * page that reads nothing about its viewer. The progress is counted from each
 * rank's journey, built from the same input the dojo reads
 * (`getRankJourneys`), so a card agrees with the rank's "Practice n / N".
 * A guest has nothing here: their tries are kept by the app on the device,
 * and the web keeps none.
 */
export async function getPracticeListProgress(): Promise<PracticeListProgress | null> {
  const user = await getOptionalUser();
  if (!user) return null;

  const { highest, journeys } = await getRankJourneys(user.id);

  const progress: Partial<Record<PracticeMenuType, PracticeProgress>> = {};
  for (const menuType of PRACTICE_MENU_TYPES) {
    const rank = rankForPracticeMenuType(menuType);
    const journey = journeys.find((candidate) => candidate.rank === rank);
    const counted = journey && practiceProgress(journey, menuType);
    if (counted) progress[menuType] = counted;
  }

  const next = nextRankSlug(highest ?? undefined);
  const nextJourney = journeys.find((candidate) => candidate.rank === next);
  return {
    highest,
    progress,
    nextStage: (nextJourney && currentStageCount(nextJourney)) ?? null,
  };
}
