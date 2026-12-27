import type { ReactNode } from 'react';

import { getStartingFen } from '@blindfold-chess/features/chess-core';

import type { SharedGameListItem } from '@/lib/db/games-read';
import type { SharedGameCardMeta } from '@/lib/games/shared-game-card-meta';

import { CatalogListCard } from '@/app/[locale]/_components/CatalogListCard';
import type { Locale } from '@/app/[locale]/_lib/types';

import { toggleGameLikeAction } from '../[id]/_actions/game-like';
import type { SharedGameCardLabels } from '../_lib/card-labels';
import { AiReviewedBadge } from './AiReviewedBadge';
import { GameColorOpeningRow } from './GameColorOpeningRow';

type Props = {
  game: SharedGameListItem;
  /** From `getSharedGameCardMeta`, for this game. */
  cardMeta: SharedGameCardMeta;
  /** From `getSharedGameCardLabels`. */
  labels: SharedGameCardLabels;
  locale: Locale;
  /** Rendered under the colour/opening row — the chunk list adds ply chips. */
  extraMeta?: ReactNode;
};

/**
 * One published game as a row in a list.
 *
 * Three lists rendered this: the public `/games/shared` index, a profile's
 * games tab, and a chunk's related games. All three passed the same seventeen
 * props to `CatalogListCard`, including the same `#game-overview` hash and the
 * comment explaining it. What they show is read the same way too:
 * `getSharedGameCardMeta` for the page of games, `getSharedGameCardLabels` for
 * the words. Only the chunk list adds anything of its own, and it
 * adds it below the shared meta row — hence `extraMeta` rather than a flag.
 */
export function SharedGameListCard({ game, cardMeta, labels, locale, extraMeta }: Props) {
  const meta = (
    <>
      <GameColorOpeningRow
        playerColor={game.playerColor}
        colorLabel={game.playerColor === 'white' ? labels.color.white : labels.color.black}
        opening={game.opening}
        openingDisplayName={
          game.opening ? labels.openingName(game.opening.slug, game.opening.name) : undefined
        }
        locale={locale}
      />
      {extraMeta}
    </>
  );

  return (
    <CatalogListCard
      id={game.id}
      fen={game.startingFen ?? getStartingFen()}
      thumbnailDisplaySettings={game.thumbnailDisplay}
      title={game.title}
      description={game.description}
      createdAt={game.createdAt}
      profile={game.author}
      likeMeta={cardMeta.likeMeta}
      replyMeta={cardMeta.replyMeta}
      detailHref={`/games/shared/${game.id}`}
      // GameReview's own hash handler scrolls to #game-overview, not the
      // generic #comments id — see GameFeedCard's home-feed equivalent.
      commentHref={`/games/shared/${game.id}#game-overview`}
      i18nNamespace="sharedGames.detail"
      toggleLikeAction={toggleGameLikeAction}
      justNowLabel={labels.justNow}
      authorFallbackLabel={labels.anonymous}
      locale={locale}
      topicKey=""
      badge={<AiReviewedBadge reviewed={cardMeta.reviewed} label={labels.aiReviewedBadge} />}
      meta={meta}
    />
  );
}
