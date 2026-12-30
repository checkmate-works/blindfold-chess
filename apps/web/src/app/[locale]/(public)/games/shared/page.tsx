/**
 * Shared Games gallery (公開対局の一覧)
 *
 * @description
 * Public catalog of community-shared blindfold games, newest first. Each card
 * uses the shared {@link SharedGameListCard} — the same thumbnail-led card the
 * profile games tab and a chunk's related games use — with the opening position as the
 * board thumbnail. Clicking a card opens the detail at that same opening board.
 * Only `public`, non-deleted games are listed.
 *
 * Publishing a finished game is the control that comes with the tabs
 * (`GamesTabs`); over the list are its order and, for a viewer who has
 * published, the filter to their own games (`?mine=1`).
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { getOptionalUser } from '@/lib/auth';
import { countGamesByAuthorId, countSharedGames, listSharedGames } from '@/lib/db/games-read';
import { getSharedGameCardMeta } from '@/lib/games/shared-game-card-meta';
import { getPaginationParams, parsePageParam } from '@/lib/pagination';

import { PageLayout } from '@/app/[locale]/_components';
import { PaginationNav } from '@/app/[locale]/_components/PaginationNav';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { GamesTabs } from '../_components/GamesTabs';
import { SharedGameListCard } from './_components/SharedGameListCard';
import { SharedGamesControls } from './_components/SharedGamesControls';
import { getSharedGameCardLabels } from './_lib/card-labels';
import { galleryHref, parseMineOnly } from './_lib/gallery-href';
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
  const [t, tGames, cardLabels, sp, everyonesCount, currentUser] = await Promise.all([
    getTranslations({ locale, namespace: 'sharedGames' }),
    getTranslations({ locale, namespace: 'gamesPage' }),
    getSharedGameCardLabels(locale),
    searchParams,
    countSharedGames(),
    getOptionalUser(),
  ]);
  const sort = parseSharedGamesSort(sp.sort);
  const page = parsePageParam(sp.page);

  // Games published without an account are not counted: they carry no author
  // until their claim token is redeemed, so the filter cannot list them either.
  // They stay reachable from the browser's own list (`/games`).
  const ownCount = currentUser ? await countGamesByAuthorId(currentUser.id) : 0;
  // Signed out there is no "own", so an address carrying the filter (a shared
  // link, an expired session) shows everyone's games.
  const mineOnly = currentUser !== null && parseMineOnly(sp.mine);
  const view = { sort, mineOnly };
  const totalCount = mineOnly ? ownCount : everyonesCount;

  const { currentPage, totalPages, limit, offset } = getPaginationParams(page, totalCount);
  const items = await listSharedGames(
    sort,
    limit,
    offset,
    currentUser?.id,
    mineOnly ? currentUser?.id : undefined
  );

  const cardMetaOf = await getSharedGameCardMeta(
    items.map((g) => g.id),
    currentUser?.id
  );

  return (
    // The same heading as `/games`: the tabs under it name the list shown.
    <PageLayout title={tGames('pageTitle')} locale={locale}>
      <div className="mb-6">
        <GamesTabs active="shared" locale={locale} />
      </div>

      <div className="mb-4">
        {/* Offered while it is on even with no game left, so it can be undone. */}
        <SharedGamesControls view={view} offersMineOnly={ownCount > 0 || mineOnly} />
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">
          {t(mineOnly ? 'list.mineEmpty' : 'list.empty')}
        </p>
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
        buildHref={(p) => `/${locale}${galleryHref(view, p)}`}
        locale={locale}
      />
    </PageLayout>
  );
}
