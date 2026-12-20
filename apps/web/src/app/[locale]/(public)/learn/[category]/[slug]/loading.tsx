'use client';

import { Button } from '@/app/_components/Button';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { Divider, PagePanel, PageTitle, SectionTitle } from '@/app/[locale]/_components';
import { BreadcrumbSkeleton } from '@/app/[locale]/_components/Breadcrumb';
import { ProseArticleSkeleton } from '@/app/[locale]/_components/ProseArticleSkeleton';

/**
 * Learn article detail loading skeleton.
 *
 * Mirrors `learn/[category]/[slug]/page.tsx`: PageTitle (dynamic article
 * title) + PagePanel containing a Markdown article body, the "Practice
 * this" rows, the previous / next article rows and the button back to the
 * contents. The section title and the button render real strings; the
 * article body and the rows are bar placeholders.
 *
 * Replaces the inherited `learn/loading.tsx` (which reserved a single card
 * grid sized for the index page).
 *
 * Client Component on purpose: this route is statically generated, and a
 * server-side locale read in a loading boundary (whether `headers()` or
 * `getLocale()`, which falls through to a `headers()` probe here) taints the
 * whole route as dynamic. `useTranslations` resolves the locale from the
 * client provider instead — both namespaces are client-classified in
 * `_lib/i18n-namespaces.ts`.
 */
export default function LearnArticleLoading() {
  const t = useTranslations('learn');
  const tNav = useTranslations('navigation');

  return (
    <div className="space-y-8">
      <PageTitle>
        <span className="inline-block h-7 md:h-8 w-2/3 bg-muted rounded align-middle animate-pulse" />
      </PageTitle>

      <PagePanel>
        {/* Article body — multi-paragraph Markdown placeholder */}
        <ProseArticleSkeleton />

        {/* Practice this (conditional in the real page; reserved for the
            common case of an article with one practice, to avoid CLS) */}
        <div className="space-y-4">
          <SectionTitle>{t('practiceThis')}</SectionTitle>
          <ul className="bg-card border border-border rounded-md overflow-hidden">
            {Array.from({ length: 1 }).map((_, i) => (
              <li
                key={i}
                className="border-b border-border last:border-b-0 px-4 py-3 animate-pulse"
              >
                <div className="flex items-center gap-3">
                  <div className="w-5 h-5 bg-muted rounded flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="h-5 bg-muted rounded w-1/2" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Previous / next article */}
        <ul className="bg-card border border-border rounded-md overflow-hidden">
          {Array.from({ length: 2 }).map((_, i) => (
            <li key={i} className="border-b border-border last:border-b-0 px-4 py-3 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-5 h-5 bg-muted rounded flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="h-5 bg-muted rounded w-1/2" />
                </div>
              </div>
            </li>
          ))}
        </ul>

        {/* Back to the learn contents (always rendered) */}
        <div className="flex justify-center">
          <Button asChild size="lg">
            {t('toContents')}
          </Button>
        </div>

        <Divider />

        {/* Breadcrumb: [Home logo] / Learn / <category> / <article title>.
            The category and article title are data-driven — bar placeholders.
            Mirrors `learn/[category]/[slug]/page.tsx`'s Breadcrumb. */}
        <BreadcrumbSkeleton
          crumbs={[{ label: tNav('learn') }, { widthClass: 'w-24' }, { widthClass: 'w-40' }]}
        />
      </PagePanel>
    </div>
  );
}
