import { getTranslations } from 'next-intl/server';

import { CHALLENGE_MENU_TYPES, type PracticeMenuType } from '@/lib/practice/registry';

import type { PracticeListItem } from '@/app/[locale]/(public)/practice/_components/PracticeList';
import { PracticeMenuCard } from '@/app/[locale]/(public)/practice/_components/PracticeMenuCard';
import type { Locale } from '@/app/[locale]/_lib/types';

import { getRankSlugForMenuType } from './module-rank-mapping';
import type { PracticeCatalogEntry } from './practice-catalog';
import type { PracticeLevel } from './practice-levels';

/** The label of every band, in the reader's locale. */
export async function getPracticeLevelLabels(
  locale: Locale
): Promise<Record<PracticeLevel, string>> {
  const t = await getTranslations({ locale, namespace: 'practice' });
  return {
    beginner: t('levelBeginner'),
    intermediate: t('levelIntermediate'),
    advanced: t('levelAdvanced'),
    expert: t('levelExpert'),
    introduction: t('levelIntroduction'),
  };
}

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
  entries: readonly PracticeCatalogEntry[]
): Promise<PracticeListItem[]> {
  const t = await getTranslations({ locale });
  const tRanks = await getTranslations({ locale, namespace: 'ranks' });
  const levelLabels = await getPracticeLevelLabels(locale);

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
          level={practice.level}
          levelLabel={levelLabels[practice.level]}
          title={t(practice.titleKey)}
          menuType={practice.menuType}
          rank={rankSlug && rankLabel ? { slug: rankSlug, label: rankLabel } : null}
        />
      ),
    };
  });
}
