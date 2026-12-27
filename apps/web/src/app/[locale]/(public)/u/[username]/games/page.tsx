/**
 * Profile Games Archive (公開ゲームアーカイブ)
 *
 * @description
 * The complete, paginated list of one member's publicly-shared games. Split
 * out of the main profile page alongside `/posts` — see that page's TSDoc for
 * why the archives, not the timeline, carry the page-numbered links.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { listGamesByAuthorId } from '@/lib/db/games-read';
import { getSharedGameCardMeta } from '@/lib/games/shared-game-card-meta';
import { pageSearchParamsCache } from '@/lib/page-search-params';
import { buildPageHref, resolvePagination } from '@/lib/pagination';

import { getSharedGameCardLabels } from '@/app/[locale]/(public)/games/shared/_lib/card-labels';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ProfileGames } from '../_components/ProfileGames';
import { ProfileShell } from '../_components/ProfileShell';
import { buildProfileArchiveMetadata } from '../_lib/archive-metadata';
import { loadProfileArchiveContext } from '../_lib/load-archive-context';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 5;

type Props = {
  params: Promise<{ locale: Locale; username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, username } = await params;

  return buildProfileArchiveMetadata({ locale, username, labelKey: 'gamesTab', segment: 'games' });
}

export default async function ProfileGamesPage({ params, searchParams }: Props) {
  const { locale, username } = await params;

  const [context, parsedParams, t, cardLabels] = await Promise.all([
    loadProfileArchiveContext({ locale, username }),
    pageSearchParamsCache.parse(searchParams),
    getTranslations({ locale, namespace: 'publicProfile' }),
    getSharedGameCardLabels(locale),
  ]);

  const { currentPage, totalPages, offset } = resolvePagination(
    parsedParams.page,
    context.shell.gamesCount,
    PAGE_SIZE
  );

  const games =
    context.shell.gamesCount > 0
      ? await listGamesByAuthorId(context.profile.id, PAGE_SIZE, offset)
      : [];
  const cardMetaOf = await getSharedGameCardMeta(
    games.map((g) => g.id),
    context.currentUserId
  );

  const buildHref = buildPageHref(`/${locale}/u/${username}/games`);

  return (
    <ProfileShell context={context} locale={locale} activeTab="games">
      <ProfileGames
        games={games}
        cardMetaOf={cardMetaOf}
        cardLabels={cardLabels}
        currentPage={currentPage}
        totalPages={totalPages}
        locale={locale}
        buildHref={buildHref}
        noGamesLabel={t('noGames')}
      />
    </ProfileShell>
  );
}
