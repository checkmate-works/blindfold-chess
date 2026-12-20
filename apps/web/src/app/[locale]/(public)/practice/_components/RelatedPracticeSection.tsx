import { Fragment } from 'react';

import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/routing';

import { relatedPractices } from '@/app/[locale]/(public)/practice/_lib/practice-catalog';
import { buildPracticeCards } from '@/app/[locale]/(public)/practice/_lib/practice-catalog-cards';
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
 * The other modules in this one's difficulty band, as the practice list
 * draws them, with a link to the whole list for the rest.
 *
 * "Related" is the band: modules of about the same difficulty. The list
 * itself is narrowed by rank instead (the band filter it used to have went
 * in 2026-12), and a rank would leave half the modules with nothing
 * related, so the link opens the list whole.
 */
export async function RelatedPracticeSection({ locale, practiceId, className }: Props) {
  const related = relatedPractices(practiceId);
  if (related.length === 0) return null;

  const [t, items] = await Promise.all([
    getTranslations({ locale, namespace: 'practice.relatedPractice' }),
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
        <Link href="/practice" locale={locale} className={`text-sm ${TEXT_LINK_MUTED_CLASSES}`}>
          {t('viewAll')}
        </Link>
      </div>
    </section>
  );
}
