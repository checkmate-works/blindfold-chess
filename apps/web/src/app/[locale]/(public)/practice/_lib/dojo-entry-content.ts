import { getTranslations } from 'next-intl/server';

import { buildRankJourney, currentStageCount } from '@blindfold-chess/features/dojo-journey';
import { EARNED_RANK_SLUGS, type EarnedRankSlug } from '@blindfold-chess/features/dojo-ranks';

import { getJourneyInput } from '@/lib/dojo/journey-input';

import type { DojoEntryContent } from '@/app/[locale]/(public)/practice/_components/DojoEntry';

/**
 * The words of the dojo's row over the practice list, and the stage a
 * visitor with no record is at. Reads nothing about the viewer (a journey
 * input without a user is empty and touches no database), so the page that
 * calls it stays static.
 */
export async function buildDojoEntryContent(locale: string): Promise<DojoEntryContent> {
  const [t, tRanks, guest] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'ranks' }),
    getJourneyInput(undefined, undefined),
  ]);

  return {
    href: `/${locale}/dojo`,
    title: t('pageTitle'),
    goals: Object.fromEntries(
      EARNED_RANK_SLUGS.map((slug) => [
        slug,
        t('entry.goal', { rank: tRanks(`rankNames.${slug}`) }),
      ])
    ) as Record<EarnedRankSlug, string>,
    allAchieved: t('entry.allAchieved', { rank: tRanks('rankNames.1dan') }),
    stages: {
      learn: t('stages.learn'),
      practice: t('stages.practice'),
      exam: t('stages.exam'),
    },
    count: t.raw('rankProgress') as string,
    examPassed: t('stageExamPassed'),
    examNotPassed: t('stageExamNotPassed'),
    guestStage: currentStageCount(buildRankJourney('5kyu', guest)) ?? null,
  };
}
