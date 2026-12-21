/**
 * Article Detail (記事詳細, `/articles/[slug]`)
 *
 * @description
 * Renders one published article (Tiptap JSON or markdown) with BlogPosting
 * JSON-LD. Serves both origins under the same URL: editorial articles (運営記事)
 * and member articles (会員記事). A member article additionally shows its
 * author's byline above the body, a report link beside the publication date,
 * and names the member as the JSON-LD `author`.
 *
 * The URL is shared rather than placed under the author's `/u/...` profile
 * because a deleted member's articles stay up while their profile returns
 * 404, so a profile-scoped URL would break.
 *
 * @design Static for every viewer
 * The page is ISR (`revalidate`) and renders the same HTML for everyone, so
 * nothing here depends on who is looking: no viewer read, no per-viewer
 * hiding. An article by someone the viewer blocked is therefore still
 * visible on this page; blocking takes effect on the dynamic lists (the
 * author's profile, the feeds). The author edits from My Page, not here.
 * `isr-user-scope-guard.test.ts` fails if a user-scoped read is added.
 *
 * @design Member articles and locales
 * A member article is a single row whose `locale` is the UI locale it was
 * written in; it has no translations. Under any other locale the existing
 * locale fallback serves that same row, and the "not translated" notice is
 * left out: there is no translation to wait for.
 */
import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { LazyMarkdownRenderer } from '@/app/_components/LazyMarkdownRenderer';
import type { TiptapJsonContent } from '@/app/admin/articles/_lib/types';
import { SITE_URL, SUPPORTED_LOCALES } from '@/config';
import { routing } from '@/i18n/routing';

import { getArticleByline } from '@/lib/articles/member-article-queries';
import { formatLocalDate } from '@/lib/i18n/format-date';
import { JsonLd, generateBlogPostingSchema } from '@/lib/seo/jsonld';
import { toMetaDescription } from '@/lib/seo/meta-description';
import { buildProfileHref } from '@/lib/users/author-profile';
import { resolveAuthorName } from '@/lib/users/display-name';

import { PageLayout } from '@/app/[locale]/_components';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { TiptapRenderer } from '@/app/[locale]/_components/TiptapRenderer';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { getPublishedArticle, getPublishedArticles } from '../_lib/queries';
import { ArticleByline } from './_components/ArticleByline';
import { ArticleReportLink } from './_components/ArticleReportLink';

export const revalidate = 1800;

/**
 * Pre-render every published editorial (locale × slug) at build time so
 * popular bot traffic hits the static cache instead of triggering on-demand
 * ISR Writes. `dynamicParams` is left at its default `true` so articles
 * published after the build still render on first visit.
 *
 * Member articles are not pre-rendered (`getPublishedArticles` returns
 * editorial articles only); each is generated on its first visit through
 * `dynamicParams`. Including them would make build time and ISR Writes grow
 * with the number of member articles times the four locales, for pages most
 * of which are rarely visited.
 */
export async function generateStaticParams(): Promise<{ locale: Locale; slug: string }[]> {
  const published = await getPublishedArticles();
  const uniqueSlugs = [...new Set(published.map((a) => a.slug))];
  return SUPPORTED_LOCALES.flatMap((locale) => uniqueSlugs.map((slug) => ({ locale, slug })));
}

type Props = {
  params: Promise<{
    locale: Locale;
    slug: string;
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const result = await getPublishedArticle(slug, locale);

  if (!result) {
    const t = await getTranslations({ locale, namespace: 'articles' });
    return {
      title: resolveTitle(t('articleNotFound'), locale),
    };
  }

  const { article, availableLocales } = result;
  // Narrow DB-sourced `locale` values (typed as plain `string`) to the
  // `Locale` union before handing them to the exhaustive metadata helpers.
  // Unknown values are filtered out of `availableLocales` (rather than
  // falling back silently) so the hreflang set never advertises an
  // unsupported locale.
  const narrowedAvailableLocales = availableLocales.filter((l): l is Locale =>
    hasLocale(routing.locales, l)
  );
  const articleLocale: Locale | undefined = hasLocale(routing.locales, article.locale)
    ? article.locale
    : undefined;
  const isFallback = articleLocale !== locale;
  const title = article.title;
  const description = toMetaDescription(article.content);

  return {
    ...generateCanonicalMetadata({
      locale,
      path: `articles/${slug}`,
      title,
      description,
      availableLocales: narrowedAvailableLocales,
      ...(isFallback &&
        articleLocale && {
          canonicalLocale: articleLocale,
        }),
    }),
    title: resolveTitle(title, isFallback && articleLocale ? articleLocale : locale),
    description,
  };
}

export default async function ArticlePage({ params }: Props) {
  const { locale, slug } = await params;
  const [result, t] = await Promise.all([
    getPublishedArticle(slug, locale),
    getTranslations({ locale, namespace: 'articles' }),
  ]);

  if (!result) {
    notFound();
  }

  const { article } = result;
  const isMemberArticle = article.origin === 'member';
  // A member article has no translations to fall back from, so the notice
  // would only promise one that is never coming.
  const showNotTranslatedNotice = !isMemberArticle && article.locale !== locale;

  // `getArticleByline` returns null for a deleted or hidden author, who is
  // then shown (and credited in JSON-LD) as the anonymous user, unlinked.
  const [byline, tCommon] = isMemberArticle
    ? await Promise.all([
        getArticleByline(article.authorId),
        getTranslations({ locale, namespace: 'Common' }),
      ])
    : [null, null];
  const bylineProfileHref = buildProfileHref(byline);
  const jsonLdAuthor = tCommon
    ? {
        name: resolveAuthorName(byline, { fallback: tCommon('anonymousUser') }),
        url: bylineProfileHref ? `${SITE_URL}/${locale}${bylineProfileHref}` : null,
      }
    : null;

  const publishedDate = article.publishedAt
    ? formatLocalDate(new Date(article.publishedAt), locale, 'long')
    : undefined;

  return (
    <>
      <JsonLd
        data={generateBlogPostingSchema({
          title: article.title,
          // Same call as `generateMetadata`'s, so the structured data and the
          // `<meta name="description">` tag report one description of this
          // page rather than two.
          description: toMetaDescription(article.content),
          slug: article.slug,
          publishedAt: article.publishedAt,
          // From the row being rendered, which under locale fallback is another
          // locale's: its edits, not the untranslated locale's, are what this
          // page shows.
          updatedAt: article.updatedAt,
          locale,
          author: jsonLdAuthor,
        })}
      />

      <PageLayout
        title={article.title}
        locale={locale}
        breadcrumb={[{ label: t('pageTitle'), href: '/articles' }, { label: article.title }]}
      >
        {isMemberArticle && <ArticleByline author={byline} locale={locale} />}
        {showNotTranslatedNotice && (
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
            {t('notTranslatedNotice')}
          </div>
        )}
        <ProseArticle>
          {article.contentFormat === 'tiptap_json' && article.contentJson ? (
            <TiptapRenderer content={article.contentJson as TiptapJsonContent} />
          ) : (
            <LazyMarkdownRenderer content={article.content} skipFirstH1={true} />
          )}
        </ProseArticle>

        {isMemberArticle ? (
          <div className="flex items-center justify-end gap-4 text-sm text-muted-foreground">
            <ArticleReportLink locale={locale} articleId={article.id} slug={article.slug} />
            {publishedDate && <p>{publishedDate}</p>}
          </div>
        ) : (
          publishedDate && (
            <p className="text-sm text-muted-foreground text-right">{publishedDate}</p>
          )
        )}
      </PageLayout>
    </>
  );
}
