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
import { PracticeIcon } from '@blindfold-chess/icons';

import { getNativeAdCreatives } from '@/lib/ads/ad';
import { LEARN_NATIVE_AD_SLOT } from '@/lib/ads/registry';
import { JsonLd, generateArticleSchema } from '@/lib/seo/jsonld';

import { CardLink, PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { NativeAdCard } from '@/app/[locale]/_components/NativeAdCard';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import {
  getPracticeModuleIconName,
  getPracticeModuleTranslationKey,
} from '@/app/[locale]/_lib/practice-modules';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ARTICLE_ICONS, type ArticleSlug, CATEGORY_STYLES } from '../../_lib/types';
import {
  getAllArticles,
  getArticle,
  getArticlesByCategory,
  getAvailableCategories,
  getCategoryCounts,
  getLearnArticleAvailableLocales,
  getPracticeModulesForArticle,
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
  const [article, t, [nativeAd]] = await Promise.all([
    getArticle(slug, locale),
    getTranslations({ locale }),
    getNativeAdCreatives(LEARN_NATIVE_AD_SLOT, locale),
  ]);

  if (!article || (article.metadata.category && article.metadata.category !== category)) {
    notFound();
  }

  const relatedPracticeModules = getPracticeModulesForArticle(slug as ArticleSlug);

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

        {nativeAd && <NativeAdCard creative={nativeAd} locale={locale} variant="card" />}

        {relatedPracticeModules && (
          <div className="space-y-4">
            <SectionTitle>{t('learn.practiceYourSkills')}</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {relatedPracticeModules.map((moduleId) => {
                const translationKey = getPracticeModuleTranslationKey(moduleId);
                return (
                  <CardLink
                    key={moduleId}
                    href={`/practice/${moduleId}`}
                    icon={
                      <PracticeIcon
                        name={getPracticeModuleIconName(moduleId)}
                        size={24}
                        aria-hidden="true"
                        className="text-primary"
                      />
                    }
                    // practice.<PRACTICE_MODULE_TRANSLATION_KEYS[moduleId]>.title / .description: practice.algebraicNotation.title, practice.boardSymmetry.title, practice.coordinateQuiz.title, practice.knightTour.title, practice.legalMoves.title, practice.positionMemory.title, practice.squareColors.title and the same seven with .description (the modules ARTICLE_PRACTICE_MAPPING names; the full map also has diagonalQuiz and fen)
                    title={t(`practice.${translationKey}.title`)}
                    description={t(`practice.${translationKey}.description`)}
                    locale={locale}
                  />
                );
              })}
            </div>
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
                  icon={ARTICLE_ICONS[relatedArticle.slug as ArticleSlug] || '📚'}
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
              const style = CATEGORY_STYLES[info.category];
              // Accessing style.icon directly for icon.

              return (
                <CardLink
                  key={info.category}
                  href={`/learn/${info.category}`}
                  icon={style.icon}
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
