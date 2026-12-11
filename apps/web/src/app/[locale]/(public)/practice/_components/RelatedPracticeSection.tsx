import { Fragment } from 'react';

import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/routing';

import {
  PRACTICE_CATALOG,
  relatedPractices,
} from '@/app/[locale]/(public)/practice/_lib/practice-catalog';
import {
  buildPracticeCards,
  getPracticeLevelLabels,
} from '@/app/[locale]/(public)/practice/_lib/practice-catalog-cards';
import { PRACTICE_LEVEL_PARAM } from '@/app/[locale]/(public)/practice/_lib/practice-levels';
import { SectionTitle } from '@/app/[locale]/_components';
import { TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = {
  locale: Locale;
  /** Route segment of the module the page is about, e.g. `diagonal-quiz`. */
  practiceId: string;
  /** Extra classes for the section, for a surface that spaces by margin. */
  className?: string;
};

/**
 * The other modules in this one's band, as the practice list draws them, with
 * a link to the list filtered to the band.
 *
 * "Related" is the band on purpose: it is the grouping the practice list
 * already offers as a filter, so the grid is exactly what the reader would
 * get by choosing this module's level there — and the link under it goes to
 * that filtered list for the rest.
 */
export async function RelatedPracticeSection({ locale, practiceId, className }: Props) {
  const self = PRACTICE_CATALOG.find((entry) => entry.id === practiceId);
  const related = relatedPractices(practiceId);
  if (!self || related.length === 0) return null;

  const [t, levelLabels, items] = await Promise.all([
    getTranslations({ locale, namespace: 'practice.relatedPractice' }),
    getPracticeLevelLabels(locale),
    buildPracticeCards(locale, related),
  ]);

  return (
    <section className={`space-y-4 ${className ?? ''}`.trim()}>
      <SectionTitle>{t('title')}</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map((item) => (
          <Fragment key={item.key}>{item.card}</Fragment>
        ))}
      </div>
      <div className="text-center">
        <Link
          href={`/practice?${PRACTICE_LEVEL_PARAM}=${self.level}`}
          locale={locale}
          className={`text-sm ${TEXT_LINK_MUTED_CLASSES}`}
        >
          {t('viewAll', { level: levelLabels[self.level] })}
        </Link>
      </div>
    </section>
  );
}
