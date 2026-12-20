/**
 * Learn Index (チェスを学ぶ, `/learn`)
 *
 * @description
 * The learn contents, as the app's learn screen lists them: a section per
 * rank in ladder order, opening with the rank's guide (教本), the reading of
 * its learn stage, then the articles its requirements' practices build on,
 * each article under the first rank that asks for it; the articles no rank
 * asks for are the columns, last. The order is `learnContents`'s, shared
 * with the app. A guide row shows how far the viewer has read it, read
 * after hydration (`GuideReadingProvider`), so the page stays static.
 *
 * @flow
 * 1. Split the articles into rank sections and columns (`getLearnContents`).
 * 2. Draw each section under the rank's name and belt colour: the guide row,
 *    then the article rows; then the columns.
 * 3. After hydration, a signed-in viewer's guide rows fill in their reading.
 */
import { Suspense } from 'react';

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import enMessages from '@/messages/en.json';
import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';

import { CURRICULUM } from '@/lib/db/data/curriculum';
import { buildGuidePathRelative, getRankGuide } from '@/lib/guides';

import { getBeltColorHex } from '@/app/[locale]/(public)/dojo/ranks/_lib/belt-colors';
import {
  Divider,
  ListLinkContainer,
  PageLayout,
  PagePanel,
  PageTitle,
  SectionTitle,
} from '@/app/[locale]/_components';
import { BreadcrumbSkeleton } from '@/app/[locale]/_components/Breadcrumb';
import { SubsectionTitle } from '@/app/[locale]/_components/SubsectionTitle';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { Locale } from '@/app/[locale]/_lib/types';

import { GuideReadingProvider } from './_components/guide-reading';
import { ArticleRow, GuideRow } from './_components/learn-rows';
import { getLearnContents } from './_lib/utils';

export const generateStaticParams = generateLocaleStaticParams;

type Props = {
  params: Promise<{
    locale: Locale;
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'metadata.learn', path: 'learn' });
}

/**
 * Every page of `rank`'s guide, in reading order, as a locale-less path
 * (`ListLink` adds the locale): a chaptered guide counts its chapters' pages
 * in turn, as the dojo numbers them.
 */
function guidePageHrefs(rank: RankSlug): string[] {
  const guide = getRankGuide(enMessages.guides.pages as Record<string, unknown>, rank);
  if (!guide) return [];
  if (guide.format === 'flat') {
    return guide.pages.map((_, i) =>
      buildGuidePathRelative(rank, i === 0 ? { kind: 'root' } : { kind: 'flat-page', page: i + 1 })
    );
  }
  return guide.chapters.flatMap((chapter) =>
    chapter.pages.map((_, i) =>
      buildGuidePathRelative(
        rank,
        i === 0
          ? { kind: 'chapter-root', chapterSlug: chapter.slug }
          : { kind: 'chapter-page', chapterSlug: chapter.slug, page: i + 1 }
      )
    )
  );
}

/** A small circle in the rank's belt colour beside its name, as the app's `BeltDot`. */
function BeltDot({ rank }: { rank: RankSlug }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-3 flex-shrink-0 rounded-full border border-border"
      style={{ backgroundColor: getBeltColorHex(rank) }}
    />
  );
}

async function LearnContent({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tRanks, tDojo, contents] = await Promise.all([
    getTranslations({ locale }),
    getTranslations({ locale, namespace: 'ranks' }),
    getTranslations({ locale, namespace: 'dojo' }),
    getLearnContents(locale),
  ]);

  // The guide's subject: its rank's curriculum section(s), as the app titles
  // a guide row. dojo.curriculum.sections.<titleKey>: algebraicNotation,
  // anchorPoints, blindfoldLegalMoves, diagonals, chunking, memorisation
  const guideTitle = (rank: RankSlug) =>
    (CURRICULUM.find((entry) => entry.slug === rank)?.sections ?? [])
      .map((section) => tDojo(`curriculum.sections.${section.titleKey}`))
      .join(' · ');

  return (
    <PageLayout
      title={t('learn.title')}
      locale={locale}
      breadcrumb={[{ label: t('navigation.learn') }]}
    >
      <SectionTitle>{t('learn.contentsTitle')}</SectionTitle>

      <GuideReadingProvider>
        <div className="space-y-8">
          {contents.sections.map((section) => (
            <section key={section.rank} className="space-y-3">
              <SubsectionTitle className="flex items-center gap-2">
                <BeltDot rank={section.rank} />
                {/* ranks.rankNames.<RankSlug>: mukyu, 5kyu, 4kyu, 3kyu, 2kyu, 1kyu, 1dan */}
                {tRanks(`rankNames.${section.rank}`)}
              </SubsectionTitle>
              <ListLinkContainer>
                {section.hasGuide && (
                  <GuideRow
                    rank={section.rank}
                    title={guideTitle(section.rank)}
                    pageHrefs={guidePageHrefs(section.rank)}
                    locale={locale}
                  />
                )}
                {section.articles.map((article) => (
                  <ArticleRow
                    key={article.slug}
                    href={`/learn/${article.category}/${article.slug}`}
                    title={article.title}
                    locale={locale}
                  />
                ))}
              </ListLinkContainer>
            </section>
          ))}

          {contents.columns.length > 0 && (
            <section className="space-y-3">
              <SubsectionTitle>{t('learn.columns')}</SubsectionTitle>
              <ListLinkContainer>
                {contents.columns.map((article) => (
                  <ArticleRow
                    key={article.slug}
                    href={`/learn/${article.category}/${article.slug}`}
                    title={article.title}
                    locale={locale}
                  />
                ))}
              </ListLinkContainer>
            </section>
          )}
        </div>
      </GuideReadingProvider>
    </PageLayout>
  );
}

/**
 * Mirrors `LearnContent` (PageTitle + PagePanel + SectionTitle + one
 * subsection per rank with its rows) to minimise CLS. Static labels resolve
 * from the `learn` namespace; the rank names and rows are bar placeholders.
 */
async function LearnSkeleton({ locale }: { locale: string }) {
  const [t, tNav] = await Promise.all([
    getTranslations({ locale, namespace: 'learn' }),
    getTranslations({ locale, namespace: 'navigation' }),
  ]);

  return (
    <div className="space-y-8">
      <PageTitle>{t('title')}</PageTitle>

      <PagePanel>
        <SectionTitle>{t('contentsTitle')}</SectionTitle>

        <div className="space-y-8">
          {[3, 3, 5, 1, 3, 1, 4].map((rows, i) => (
            <div key={i} className="space-y-3 animate-pulse">
              <div className="h-6 bg-muted rounded w-24" />
              <ul className="bg-card border border-border rounded-md overflow-hidden">
                {Array.from({ length: rows }).map((_, j) => (
                  <li key={j} className="border-b border-border last:border-b-0 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="size-7 bg-muted rounded-md flex-shrink-0" />
                      <div className="h-5 bg-muted rounded w-1/2" />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <Divider />

        <BreadcrumbSkeleton crumbs={[{ label: tNav('learn'), current: true }]} />
      </PagePanel>
    </div>
  );
}

/**
 * Deliberately NOT a segment-level `loading.tsx`. A `loading.tsx` file here
 * would wrap this whole subtree (including `/learn/[category]/[slug]` two
 * levels down) in a `<Suspense>` boundary, so navigating straight into a
 * specific article (e.g. from the many `/learn/{category}/{slug}` deep
 * links scattered across practice pages) would flash this contents
 * skeleton before the article page's own skeleton mounted. Scoping the
 * boundary inside this page's own JSX means it only exists in the render
 * tree when this exact route is the matched leaf.
 */
export default async function LearnPage({ params }: Props) {
  const { locale } = await params;
  return (
    <Suspense fallback={<LearnSkeleton locale={locale} />}>
      <LearnContent params={params} />
    </Suspense>
  );
}
