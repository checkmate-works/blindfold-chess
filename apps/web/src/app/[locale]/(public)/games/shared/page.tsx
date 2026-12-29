/**
 * Shared Games gallery (公開対局の一覧)
 *
 * @description
 * Public catalog of community-shared blindfold games, newest first. Each card
 * uses the shared {@link SharedGameListCard} — the same thumbnail-led card the
 * profile games tab and a chunk's related games use — with the opening position as the
 * board thumbnail. Clicking a card opens the detail at that same opening board.
 * Only `public`, non-deleted games are listed.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { Link } from '@/i18n/routing';

import { getOptionalUser } from '@/lib/auth';
import { countSharedGames, listSharedGames } from '@/lib/db/games-read';
import { getSharedGameCardMeta } from '@/lib/games/shared-game-card-meta';
import { getPaginationParams, parsePageParam } from '@/lib/pagination';

import { PageLayout } from '@/app/[locale]/_components';
import { PaginationNav } from '@/app/[locale]/_components/PaginationNav';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { GamesTabs } from '../_components/GamesTabs';
import { PublishExistingGameButton } from './_components/PublishExistingGameButton';
import { SharedGameListCard } from './_components/SharedGameListCard';
import { SharedGamesSort } from './_components/SharedGamesSort';
import { getSharedGameCardLabels } from './_lib/card-labels';
import { getMyPublishedGames } from './_lib/my-published-games';
import { parseSharedGamesSort } from './_lib/sort';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'sharedGames',
    path: 'games/shared',
    titleKey: 'list.title',
    omitDescription: true,
  });
}

export default async function SharedGamesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tGames, cardLabels, sp, totalCount, currentUser] = await Promise.all([
    getTranslations({ locale, namespace: 'sharedGames' }),
    getTranslations({ locale, namespace: 'gamesPage' }),
    getSharedGameCardLabels(locale),
    searchParams,
    countSharedGames(),
    getOptionalUser(),
  ]);
  const sort = parseSharedGamesSort(sp.sort);
  const page = parsePageParam(sp.page);

  const { currentPage, totalPages, limit, offset } = getPaginationParams(page, totalCount);
  const items = await listSharedGames(sort, limit, offset, currentUser?.id);

  const [cardMetaOf, myPublished] = await Promise.all([
    getSharedGameCardMeta(
      items.map((g) => g.id),
      currentUser?.id
    ),
    currentUser ? getMyPublishedGames(currentUser.id) : null,
  ]);

  return (
    // The same heading as `/games`: the tabs under it name the list shown.
    <PageLayout title={tGames('pageTitle')} locale={locale}>
      <div className="mb-6">
        <GamesTabs active="shared" locale={locale} />
      </div>

      {/*
       * "My published games" points at the viewer's own profile archive
       * (`/u/[username]/games`) rather than filtering this list in place: the
       * archive already renders the same cards scoped to one author, so an
       * owner filter here would be a second copy of it, with `sort` / `page` /
       * owner to keep combined across the sort control and the pagination
       * links. Absent for viewers with nothing to show — see
       * {@link getMyPublishedGames}.
       */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PublishExistingGameButton locale={locale} />
        {myPublished && (
          <Link
            href={`/u/${myPublished.username}/games`}
            locale={locale}
            className={`text-sm ${TEXT_LINK_CLASSES}`}
          >
            {t('list.myPublished')} ({myPublished.count})
          </Link>
        )}
      </div>

      {/* Kept on its own line directly above the list it orders. */}
      <div className="mt-3 mb-4 flex justify-end">
        <SharedGamesSort currentSort={sort} />
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">{t('list.empty')}</p>
      ) : (
        <div className="space-y-3">
          {items.map((g) => (
            <SharedGameListCard
              key={g.id}
              game={g}
              cardMeta={cardMetaOf(g.id)}
              labels={cardLabels}
              locale={locale}
            />
          ))}
        </div>
      )}

      <PaginationNav
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={(p) => {
          const query = new URLSearchParams();
          if (sort !== 'new') query.set('sort', sort);
          query.set('page', String(p));
          return `/${locale}/games/shared?${query.toString()}`;
        }}
        locale={locale}
      />
    </PageLayout>
  );
}
