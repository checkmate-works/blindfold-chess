import type { SharedGameListItem } from '@/lib/db/games-read';
import type { SharedGameCardMeta } from '@/lib/games/shared-game-card-meta';

import { SharedGameListCard } from '@/app/[locale]/(public)/games/shared/_components/SharedGameListCard';
import type { SharedGameCardLabels } from '@/app/[locale]/(public)/games/shared/_lib/card-labels';
import { PaginationNav } from '@/app/[locale]/_components/PaginationNav';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = {
  games: SharedGameListItem[];
  cardMetaOf: (gameId: string) => SharedGameCardMeta;
  cardLabels: SharedGameCardLabels;
  currentPage: number;
  totalPages: number;
  locale: Locale;
  buildHref: (page: number) => string;
  noGamesLabel: string;
};

/**
 * Games tab on a public profile — lists a user's publicly-shared games using the
 * same {@link SharedGameListCard} the shared-games gallery uses, with the player's
 * colour + detected opening on the meta row. Presentational: the caller reads
 * the cards' counters and words and passes them in.
 */
export function ProfileGames({
  games,
  cardMetaOf,
  cardLabels,
  currentPage,
  totalPages,
  locale,
  buildHref,
  noGamesLabel,
}: Props) {
  return (
    <div>
      <div className="mt-4 space-y-3">
        {games.length > 0 ? (
          games.map((g) => (
            <SharedGameListCard
              key={g.id}
              game={g}
              cardMeta={cardMetaOf(g.id)}
              labels={cardLabels}
              locale={locale}
            />
          ))
        ) : (
          <p className="py-8 text-center text-muted-foreground">{noGamesLabel}</p>
        )}
      </div>

      <PaginationNav
        locale={locale}
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildHref}
      />
    </div>
  );
}
