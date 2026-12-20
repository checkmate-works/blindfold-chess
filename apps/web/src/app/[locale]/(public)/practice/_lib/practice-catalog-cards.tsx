import { getTranslations } from 'next-intl/server';

import { practiceLevel } from '@blindfold-chess/features/practice-registry';

import { CHALLENGE_MENU_TYPES, type PracticeMenuType } from '@/lib/practice/registry';

import type { PracticeListItem } from '@/app/[locale]/(public)/practice/_components/PracticeList';
import { PracticeMenuCard } from '@/app/[locale]/(public)/practice/_components/PracticeMenuCard';
import type { Locale } from '@/app/[locale]/_lib/types';

import { getRankSlugForMenuType } from './module-rank-mapping';
import type { PracticeCatalogEntry } from './practice-catalog';

/**
 * The practice-list card for each entry, rendered on the server, keyed and
 * tagged with its rank and with whether it is a timed challenge.
 *
 * Every surface that shows modules as cards draws them through here, so a
 * module looks the same on the practice list as it does anywhere it is
 * offered as a related practice.
 */
export async function buildPracticeCards(
  locale: Locale,
  entries: readonly PracticeCatalogEntry[],
  /** The cards' title level; see `PracticeMenuCard`. */
  headingLevel: 'h3' | 'h4' = 'h3'
): Promise<PracticeListItem[]> {
  const t = await getTranslations({ locale });
  const tRanks = await getTranslations({ locale, namespace: 'ranks' });
  const tPractice = await getTranslations({ locale, namespace: 'practice' });
  const labels = {
    details: tPractice('details'),
    tried: tPractice('tried'),
    // Raw: the chip fills in the counts on the client.
    triedCount: tPractice.raw('triedCount') as string,
  };
  const levelLabels = {
    beginner: tPractice('levelBeginner'),
    intermediate: tPractice('levelIntermediate'),
    advanced: tPractice('levelAdvanced'),
    expert: tPractice('levelExpert'),
    introduction: tPractice('levelIntroduction'),
  };

  return entries.map((practice) => {
    const rankSlug = getRankSlugForMenuType(practice.menuType);
    // ranks.rankNames.<RankSlug>: ranks.rankNames.mukyu, ranks.rankNames.5kyu, ranks.rankNames.4kyu, ranks.rankNames.3kyu, ranks.rankNames.2kyu, ranks.rankNames.1kyu, ranks.rankNames.1dan (ALL_RANK_SLUGS)
    const rankLabel = rankSlug ? tRanks(`rankNames.${rankSlug}`) : null;
    return {
      key: practice.id,
      rank: rankSlug ?? null,
      challenge: (CHALLENGE_MENU_TYPES as readonly PracticeMenuType[]).includes(practice.menuType),
      card: (
        <PracticeMenuCard
          locale={locale}
          href={`/practice/${practice.id}`}
          labels={labels}
          level={{
            band: practiceLevel(practice.menuType),
            label: levelLabels[practiceLevel(practice.menuType)],
          }}
          headingLevel={headingLevel}
          title={t(practice.titleKey)}
          menuType={practice.menuType}
          rank={
            rankSlug && rankLabel
              ? {
                  slug: rankSlug,
                  label: rankLabel,
                  pressLabel: tPractice('rankSheet.pillLabel', { rank: rankLabel }),
                }
              : null
          }
        />
      ),
    };
  });
}
