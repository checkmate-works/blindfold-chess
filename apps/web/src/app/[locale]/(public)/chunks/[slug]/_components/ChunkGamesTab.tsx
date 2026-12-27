import { getTranslations } from 'next-intl/server';

import { getSharedGameCardLabels } from '@/app/[locale]/(public)/games/shared/_lib/card-labels';
import type { Locale } from '@/app/[locale]/_lib/types';

import type { ChunkDetailData } from '../_lib/load-chunk-detail';
import { RelatedGamesList } from './RelatedGamesList';

/**
 * The Games tab panel of the chunk detail page: the publicly-visible games
 * linking this chunk, rendered via RelatedGamesList. Server component —
 * fetches only the translations it renders.
 */
export async function ChunkGamesTab({
  locale,
  games,
  cardMetaOf,
}: {
  locale: Locale;
  games: ChunkDetailData['relatedGames'];
  cardMetaOf: ChunkDetailData['relatedGamesCardMeta'];
}) {
  const [t, tChunks, tHome, cardLabels] = await Promise.all([
    getTranslations({ locale, namespace: 'topics.chunks' }),
    getTranslations({ locale, namespace: 'chunks' }),
    getTranslations({ locale, namespace: 'home.gameList' }),
    getSharedGameCardLabels(locale),
  ]);

  return (
    <>
      {games.length > 0 && (
        <p className="text-sm text-muted-foreground">{tChunks('detail.relatedGamesDescription')}</p>
      )}
      <RelatedGamesList
        games={games}
        cardMetaOf={cardMetaOf}
        cardLabels={cardLabels}
        locale={locale}
        emptyLabel={t('relatedGames.empty')}
        moveLabel={(n) => t('relatedGames.moveLabel', { n })}
        newGameLabel={tHome('newGame')}
      />
    </>
  );
}
