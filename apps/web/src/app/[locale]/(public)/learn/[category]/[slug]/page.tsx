/**
 * Learn Article (学習記事, `/learn/[category]/[slug]`)
 *
 * @description
 * Renders one markdown learning article with Article JSON-LD, then what the
 * app's article screen shows after it: the practices that put it to use
 * ("Practice this"), the previous and next article within its rank's
 * section of the learn contents (or the columns), and a way back to the
 * contents.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { Button } from '@/app/_components/Button';
import { LazyMarkdownRenderer } from '@/app/_components/LazyMarkdownRenderer';
import { SUPPORTED_LOCALES } from '@/config';
import { Link } from '@/i18n/routing';
import {
  adjacentLearnArticles,
  practicesForArticle,
} from '@blindfold-chess/features/practice-articles';
import { PracticeIcon } from '@blindfold-chess/icons';
import { HiArrowLeft, HiArrowRight, HiListBullet } from 'react-icons/hi2';

import { JsonLd, generateArticleSchema } from '@/lib/seo/jsonld';

import { PRACTICE_CATALOG } from '@/app/[locale]/(public)/practice/_lib/practice-catalog';
import { ListLink, ListLinkContainer, PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import {
  getAllArticles,
  getArticle,
  getLearnArticleAvailableLocales,
  getLearnContents,
} from '../../_lib/utils';

type Props = {
  params: Promise<{
    locale: Locale;
    slug: string;
    category: string;
  }>;
};

export async function generateStaticParams(): Promise<
  { locale: Locale; category: string; slug: string }[]
> {
  const results = await Promise.all(
    SUPPORTED_LOCALES.map(async (locale) => {
      const articles = await getAllArticles(locale);
      return articles
        .filter((article) => article.category)
        .map((article) => ({ locale, category: article.category, slug: article.slug }));
    })
  );
  return results.flat();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug, category } = await params;
  setRequestLocale(locale);
  const article = await getArticle(slug, locale);

  if (!article || (article.metadata.category && article.metadata.category !== category)) {
    const t = await getTranslations({ locale, namespace: 'learn' });
    return {
      title: t('articleNotFound'),
    };
  }

  const title = article.metadata.title;
  const description = article.metadata.excerpt;
  const availableLocales = getLearnArticleAvailableLocales(slug);

  return {
    ...generateCanonicalMetadata({
      locale,
      path: `learn/${category}/${slug}`,
      title,
      description,
      availableLocales,
    }),
    title: resolveTitle(title, locale),
    description,
  };
}

export default async function LearnArticlePage({ params }: Props) {
  const { locale, slug, category } = await params;
  setRequestLocale(locale);
  const [article, t] = await Promise.all([getArticle(slug, locale), getTranslations({ locale })]);

  if (!article || (article.metadata.category && article.metadata.category !== category)) {
    notFound();
  }

  // The practices that put this article to use, from the table both apps
  // share (the app's article screen lists the same rows), in list order.
  const practices = practicesForArticle(slug).flatMap((menuType) =>
    PRACTICE_CATALOG.filter((entry) => entry.menuType === menuType)
  );

  // The articles either side of this one in the learn contents, within its
  // rank's section (or the columns), as the app's article screen links them.
  const neighbours = adjacentLearnArticles(await getLearnContents(locale), slug);

  const articleSchemaData = {
    title: article.metadata.title,
    description: article.metadata.excerpt,
    slug: article.metadata.slug,
    category: article.metadata.category,
    publishedAt: article.metadata.publishedAt,
    locale,
  };

  return (
    <>
      <JsonLd data={generateArticleSchema(articleSchemaData)} />
      <PageLayout
        title={article.metadata.title}
        locale={locale}
        breadcrumb={[
          { label: t('navigation.learn'), href: '/learn' },
          // learn.categories.<ArticleCategory>: learn.categories.notation, learn.categories.coordinates, learn.categories.moves, learn.categories.memory, learn.categories.practice (ARTICLE_CATEGORIES; the route param must equal article.metadata.category, checked above)
          { label: t(`learn.categories.${category}`), href: `/learn/${category}` },
          { label: article.metadata.title },
        ]}
      >
        {/* Article content with narrower width for readability */}
        <ProseArticle>
          <LazyMarkdownRenderer content={article.content} skipFirstH1={true} />
        </ProseArticle>

        {practices.length > 0 && (
          <div className="space-y-4">
            <SectionTitle>{t('learn.practiceThis')}</SectionTitle>
            <ListLinkContainer>
              {practices.map((practice) => (
                <ListLink
                  key={practice.menuType}
                  href={`/practice/${practice.id}`}
                  icon={
                    <PracticeIcon
                      name={practice.menuType}
                      size={20}
                      aria-hidden="true"
                      className="text-primary"
                    />
                  }
                  // PRACTICE_CATALOG's titleKey: practice.<module>.title, or recall.title
                  title={t(practice.titleKey)}
                  locale={locale}
                />
              ))}
            </ListLinkContainer>
          </div>
        )}

        {(neighbours.previous || neighbours.next) && (
          <ListLinkContainer>
            {(['previous', 'next'] as const).map((direction) => {
              const neighbour = neighbours[direction];
              if (!neighbour) return null;
              const Arrow = direction === 'previous' ? HiArrowLeft : HiArrowRight;
              return (
                <ListLink
                  key={direction}
                  href={`/learn/${neighbour.category}/${neighbour.slug}`}
                  icon={<Arrow aria-hidden="true" className="size-5 text-primary" />}
                  title={neighbour.title}
                  // learn.previousArticle, learn.nextArticle
                  meta={t(`learn.${direction}Article`)}
                  locale={locale}
                />
              );
            })}
          </ListLinkContainer>
        )}

        <div className="flex justify-center">
          <Link href="/learn" locale={locale}>
            <Button asChild size="lg" icon={<HiListBullet aria-hidden="true" />}>
              {t('learn.toContents')}
            </Button>
          </Link>
        </div>
      </PageLayout>
    </>
  );
}
