/**
 * Profile Articles Archive (会員記事アーカイブ)
 *
 * @description
 * The complete, paginated list of one member's published articles, newest
 * first. This and the home feed are where members' articles are listed: the
 * `/articles` index is for editorial articles only, so without this tab a
 * reader could reach a member's article only from the feed, while it is
 * recent.
 *
 * Whether the profile may be shown at all — unknown, deleted, private,
 * blocked in either direction, or banned — is decided by
 * `loadProfileArchiveContext`, as on every other archive, and this page does
 * not judge it again. A banned member's profile is hidden there while their
 * articles stay readable at their own URLs; an article that has to go is
 * taken down individually by an admin, and the listing query leaves it out.
 *
 * The page count comes from the shell's `articlesCount`, which is cached for
 * five minutes for every viewer but the owner, so just after a publish the
 * count and the list can disagree briefly — the same as the other archives.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { listPublishedMemberArticlesByAuthor } from '@/lib/articles/member-article-queries';
import { pageSearchParamsCache } from '@/lib/page-search-params';
import { buildPageHref, resolvePagination } from '@/lib/pagination';

import { PaginationNav } from '@/app/[locale]/_components/PaginationNav';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ProfileShell } from '../_components/ProfileShell';
import { buildProfileArchiveMetadata } from '../_lib/archive-metadata';
import { loadProfileArchiveContext } from '../_lib/load-archive-context';
import { ProfileArticleCard } from './_components/ProfileArticleCard';

export const dynamic = 'force-dynamic';

/**
 * Twice the other archives' five: their cards each carry a board or a game
 * preview, while an article card is a few lines of text.
 */
const PAGE_SIZE = 10;

type Props = {
  params: Promise<{ locale: Locale; username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, username } = await params;

  return buildProfileArchiveMetadata({
    locale,
    username,
    labelKey: 'articlesTab',
    segment: 'articles',
  });
}

export default async function ProfileArticlesPage({ params, searchParams }: Props) {
  const { locale, username } = await params;

  const [context, parsedParams, t] = await Promise.all([
    loadProfileArchiveContext({ locale, username }),
    pageSearchParamsCache.parse(searchParams),
    getTranslations({ locale, namespace: 'publicProfile' }),
  ]);

  const { currentPage, totalPages, offset } = resolvePagination(
    parsedParams.page,
    context.shell.articlesCount,
    PAGE_SIZE
  );

  const articles =
    context.shell.articlesCount > 0
      ? await listPublishedMemberArticlesByAuthor(context.profile.id, PAGE_SIZE, offset)
      : [];

  const buildHref = buildPageHref(`/${locale}/u/${username}/articles`);

  return (
    <ProfileShell context={context} locale={locale} activeTab="articles">
      <div className="mt-4 space-y-3">
        {articles.length > 0 ? (
          articles.map((article) => (
            <ProfileArticleCard key={article.id} article={article} locale={locale} />
          ))
        ) : (
          <p className="py-8 text-center text-muted-foreground">{t('noArticles')}</p>
        )}
      </div>

      <PaginationNav
        locale={locale}
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildHref}
      />
    </ProfileShell>
  );
}
