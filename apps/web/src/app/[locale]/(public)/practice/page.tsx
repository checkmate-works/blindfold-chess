/**
 * Practice List (練習, `/practice`)
 *
 * @description
 * The app's practice tab on the web: every practice module as a card,
 * narrowed by rank with a row of chips and split into the timed challenges
 * and the free-play drills (`PracticeList`). The two apps list the modules
 * in one shared order (`PRACTICE_LIST_ORDER`).
 *
 * Under the section title comes one row into the dojo that carries the next
 * goal (`DojoEntry`), then the module list, as in the app's practice tab.
 * Today's puzzle and a link to the leaderboard used to frame the list; they
 * went so the two apps show the same screen, and the puzzle is reached from
 * the home screen instead.
 *
 * Until 2026-12 the list was narrowed by difficulty band (beginner to
 * expert, and introduction) instead of by rank. The rank is what the dojo
 * asks for and what the app's list was already narrowed by, so the web
 * took it over; the bands are still what "related practice" means on a
 * module's own page (`PRACTICE_LEVELS`).
 *
 * @flow
 * - Challenges: Coordinate Quiz, Legal Moves, Board Symmetry, Square
 *   Colors, Diagonal Quiz, Route Planner
 * - Free play: Quadrant Anchors, Knight's Tour, Algebraic Notation, FEN
 *   Reconstruction, Position Memory, Recall, Puzzle
 * - `?rank=<slug>` opens the list narrowed to a rank (the dojo's practice
 *   stage links here so)
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { SITE_URL } from '@/config';

import { JsonLd, generateItemListSchema } from '@/lib/seo/jsonld';

import { RankGoalCard } from '@/app/[locale]/(public)/dojo/_components/RankGoalCard';
import { PracticeList } from '@/app/[locale]/(public)/practice/_components/PracticeList';
import { RankStandingPill } from '@/app/[locale]/(public)/practice/_components/RankStandingPill';
import { buildDojoEntryContent } from '@/app/[locale]/(public)/practice/_lib/dojo-entry-content';
import { PRACTICE_CATALOG } from '@/app/[locale]/(public)/practice/_lib/practice-catalog';
import { buildPracticeCards } from '@/app/[locale]/(public)/practice/_lib/practice-catalog-cards';
import {
  practiceFilterRanks,
  rankSheetHeadingId,
} from '@/app/[locale]/(public)/practice/_lib/practice-rank-filter';
import { PageLayout } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = {
  params: Promise<{
    locale: Locale;
  }>;
};

export const generateStaticParams = generateLocaleStaticParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'metadata.practice', path: 'practice' });
}

export default async function PracticePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale });

  const itemListItems = PRACTICE_CATALOG.map((practice) => ({
    name: t(practice.titleKey),
    url: `${SITE_URL}/${locale}/practice/${practice.id}`,
  }));

  // Every card is rendered here, on the server, and the filter only decides
  // which of them to show — so the prerendered HTML carries the whole list.
  // h4: under the list's section title and its two subsections.
  const items = await buildPracticeCards(locale, PRACTICE_CATALOG, 'h4');
  const filterRanks = practiceFilterRanks(PRACTICE_CATALOG.map((practice) => practice.menuType));

  // Every rank a card can carry gets its introduction rendered here, so the
  // sheet opens without a round trip. Only the standing pill in it depends
  // on the viewer, and it is drawn on the client.
  const standingLabels = {
    achieved: t('dojo.status.achieved'),
    next: t('dojo.status.next'),
    locked: t('dojo.status.locked'),
  };
  const rankCards = Object.fromEntries(
    filterRanks.map((slug) => [
      slug,
      <RankGoalCard
        key={slug}
        locale={locale}
        slug={slug}
        headingId={rankSheetHeadingId(slug)}
        trailing={<RankStandingPill slug={slug} labels={standingLabels} />}
      />,
    ])
  );

  return (
    <>
      <JsonLd data={generateItemListSchema(itemListItems)} />
      <PageLayout
        title={t('practice.title')}
        locale={locale}
        breadcrumb={[{ label: t('navigation.practice') }]}
      >
        <PracticeList
          dojo={await buildDojoEntryContent(locale)}
          items={items}
          ranks={filterRanks.map((slug) => ({
            slug,
            // ranks.rankNames.<RankSlug>: ranks.rankNames.mukyu, ranks.rankNames.5kyu, ranks.rankNames.4kyu, ranks.rankNames.3kyu, ranks.rankNames.2kyu
            label: t(`ranks.rankNames.${slug}`),
          }))}
          allLabel={t('practice.filter.all')}
          filterLabel={t('practice.filter.label')}
          listHeading={t('practice.modulesTitle')}
          challengeHeading={t('practice.challengeSection')}
          freePlayHeading={t('practice.freePlaySection')}
          rankSheet={{
            cards: rankCards,
            locale,
            showPracticesLabels: Object.fromEntries(
              filterRanks.map((slug) => [
                slug,
                t('practice.rankSheet.showPractices', { rank: t(`ranks.rankNames.${slug}`) }),
              ])
            ),
            openRankLabel: t('practice.rankSheet.openRank'),
            closeLabel: t('Common.close'),
          }}
        />
      </PageLayout>
    </>
  );
}
