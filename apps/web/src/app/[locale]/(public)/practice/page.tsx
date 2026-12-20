/**
 * Practice List (練習, `/practice`)
 *
 * @description
 * Lists every practice module as a card carrying the module's line icon
 * (`PracticeIcon` from `@blindfold-chess/icons`, shared with the mobile app), the rank
 * it contributes toward, and an example band showing the question it asks
 * (`PracticeCardVisual`). One grid, narrowed by difficulty through
 * `PracticeLevelFilter` rather than split under per-level headings — the
 * headings pushed the later bands below the fold on a phone, and a reader
 * looking for "something at my level" had to scroll past the other bands to
 * find out what was in theirs.
 *
 * Holds the module list and nothing else, as the app's practice tab does.
 * Today's puzzle and the links on to the dojo and the leaderboard used to
 * frame it; they went so the two apps show the same screen, and the
 * puzzle is reached from the home screen instead.
 *
 * @flow
 * - Beginner: Square Colors, Coordinate Quiz, Legal Moves
 * - Intermediate: Diagonal Quiz, Board Symmetry, Route Planner
 * - Advanced: Position Memory, Puzzle
 * - Expert: Knight's Tour, Recall
 * - Introduction: Algebraic Notation, FEN Reconstruction, Quadrant Anchors
 *
 * The bands each say something the others do not, so the list keeps all
 * five. Merging them to fit the filter into one row on a phone was tried
 * (2026-09) and cost more than it saved: Expert inside Advanced hid which
 * two modules are the hard ones, and Introduction inside Beginner both lost
 * "this is reference material, not a step" and moved the notation modules
 * to the top of the unfiltered grid, where the list had always ended with
 * them. The filter wraps instead. See `PRACTICE_LEVELS`.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { SITE_URL } from '@/config';

import { JsonLd, generateItemListSchema } from '@/lib/seo/jsonld';

import { PracticeLevelFilter } from '@/app/[locale]/(public)/practice/_components/PracticeLevelFilter';
import { PRACTICE_CATALOG } from '@/app/[locale]/(public)/practice/_lib/practice-catalog';
import {
  buildPracticeCards,
  getPracticeLevelLabels,
} from '@/app/[locale]/(public)/practice/_lib/practice-catalog-cards';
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

  const levelLabels = await getPracticeLevelLabels(locale);

  // Every card is rendered here, on the server, and the filter only decides
  // which of them to show — so the prerendered HTML carries the whole list.
  const items = await buildPracticeCards(locale, PRACTICE_CATALOG);

  return (
    <>
      <JsonLd data={generateItemListSchema(itemListItems)} />
      <PageLayout
        title={t('practice.title')}
        locale={locale}
        breadcrumb={[{ label: t('navigation.practice') }]}
      >
        <PracticeLevelFilter
          items={items}
          basePath={`/${locale}/practice`}
          levelLabels={levelLabels}
          allLabel={t('practice.filter.all')}
          filterLabel={t('practice.filter.label')}
          listHeading={t('practice.modulesTitle')}
        />
      </PageLayout>
    </>
  );
}
