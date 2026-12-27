'use server';

import type { GuideReadingProgress } from '@blindfold-chess/features/dojo-journey';
import { guideReadingProgress } from '@blindfold-chess/features/dojo-journey';
import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';

import { getOptionalUser } from '@/lib/auth';
import { GUIDE_PAGE_COUNTS } from '@/lib/dojo/journey-input';
import { getRankJourneys } from '@/lib/dojo/rank-journeys';

/** How far each guide is read, by rank; a rank with no guide is absent. */
export type GuideReadingByRank = Partial<Record<RankSlug, GuideReadingProgress>>;

/**
 * How far the signed-in viewer has read each guide, for the learn contents'
 * guide rows, or `null` for a guest.
 *
 * @description
 * Called from the browser after hydration, so `/learn` stays a static page
 * that reads nothing about its viewer. The pages are counted from every
 * rank's journey, built from the input the dojo reads (`getRankJourneys`),
 * by the same `guideReadingProgress` the app's contents use, so a guide reads
 * "2 of 5 pages" on both. A guest has nothing here: the web keeps no guest
 * record of guide pages (the app keeps a guest's on the device).
 */
export async function getGuideReadingProgress(): Promise<GuideReadingByRank | null> {
  const user = await getOptionalUser();
  if (!user) return null;

  const { journeys } = await getRankJourneys(user.id);
  const reading: GuideReadingByRank = {};
  for (const [rank, total] of Object.entries(GUIDE_PAGE_COUNTS) as [RankSlug, number][]) {
    reading[rank] = guideReadingProgress(journeys, rank, total);
  }
  return reading;
}
