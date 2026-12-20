/**
 * Learn Article (学習記事, `/learn/[category]/[slug]`)
 *
 * @description
 * Renders one markdown learning article with Article JSON-LD and the practice pages it relates to.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { LazyMarkdownRenderer } from '@/app/_components/LazyMarkdownRenderer';
import { SUPPORTED_LOCALES } from '@/config';
import { practicesForArticle } from '@blindfold-chess/features/practice-articles';
import { PracticeIcon } from '@blindfold-chess/icons';

import { JsonLd, generateArticleSchema } from '@/lib/seo/jsonld';

import { PRACTICE_CATALOG } from '@/app/[locale]/(public)/practice/_lib/practice-catalog';
import {
  CardLink,
  ListLink,
  ListLinkContainer,
  PageLayout,
  SectionTitle,
} from '@/app/[locale]/_components';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ArticleCategoryIcon, ArticleIcon } from '../../_lib/article-icons';
import {
  getAllArticles,
  getArticle,
  getArticlesByCategory,
  getAvailableCategories,
  getCategoryCounts,
  getLearnArticleAvailableLocales,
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

  // Get related articles from the same category
  const articleCategory = article.metadata.category;
  const relatedArticles = articleCategory
    ? (await getArticlesByCategory(articleCategory, locale)).filter((a) => a.slug !== slug)
    : [];

  // Get category data for CategoryIndex
  const categoryCounts = await getCategoryCounts(locale);
  const availableCategories = getAvailableCategories();

  const categoryInfos = availableCategories.map((cat) => ({
    category: cat,
    // learn.categories.<ArticleCategory>: learn.categories.notation, learn.categories.coordinates, learn.categories.moves, learn.categories.memory, learn.categories.practice (ARTICLE_CATEGORIES via getAvailableCategories)
    label: t(`learn.categories.${cat}`),
    count: categoryCounts[cat],
    countLabel: t('learn.articleCount', { count: categoryCounts[cat] }),
  }));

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

        {relatedArticles.length > 0 && (
          <div className="space-y-4">
            <SectionTitle>{t('learn.relatedArticles')}</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {relatedArticles.map((relatedArticle) => (
                <CardLink
                  key={relatedArticle.slug}
                  href={`/learn/${category}/${relatedArticle.slug}`}
                  icon={<ArticleIcon slug={relatedArticle.slug} />}
                  title={relatedArticle.title}
                  description={relatedArticle.excerpt}
                  locale={locale}
                />
              ))}
            </div>
          </div>
        )}

        <div className="space-y-4">
          <SectionTitle>{t('learn.browseByCategory')}</SectionTitle>
          <div className="space-y-4">
            {categoryInfos.map((info) => {
              return (
                <CardLink
                  key={info.category}
                  href={`/learn/${info.category}`}
                  icon={<ArticleCategoryIcon category={info.category} />}
                  title={info.label}
                  description={t('learn.articleCount', { count: info.count })}
                  locale={locale}
                  className={
                    info.category === articleCategory ? 'border-primary ring-1 ring-primary' : ''
                  }
                />
              );
            })}
          </div>
        </div>
      </PageLayout>
    </>
  );
}
