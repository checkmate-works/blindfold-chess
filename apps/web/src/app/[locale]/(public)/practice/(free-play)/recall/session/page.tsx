/**
 * Recall Session (棋譜再現 練習中, `/practice/recall/session`)
 *
 * @description
 * Runs the game-recall session over the moves passed in the query string, redirecting to the setup page when they are missing.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';

import type { AlgebraicNotation } from '@blindfold-chess/types';

import { sanitizeNext } from '@/lib/safe-next';

import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { LocaleSearchPageProps as Props } from '@/app/[locale]/_lib/types';

import { RecallSessionClient } from '../_components/RecallSessionClient';
import { parseAutoOpponentParam, readRecallPgn } from '../_lib';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });

  const title = `${t('recall.title')} - ${t('recall.session')}`;

  return {
    ...generateCanonicalMetadata({ locale, path: 'practice/recall/session', title }),
    title: resolveTitle(title, locale),
  };
}

function parseMoves(movesParam: string | undefined): AlgebraicNotation[] | undefined {
  if (!movesParam) return undefined;
  try {
    const parsed = JSON.parse(movesParam);
    return Array.isArray(parsed) ? (parsed as AlgebraicNotation[]) : undefined;
  } catch {
    return undefined;
  }
}

export default async function RecallSessionPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const search = await searchParams;
  const t = await getTranslations({ locale });

  const pgn = typeof search.pgn === 'string' ? search.pgn : undefined;
  const fen = typeof search.fen === 'string' ? search.fen : undefined;
  // Every link the site builds lists its moves. The PGN is read only for a
  // link without them, and an empty list counts as none: the finished-game
  // recall link sends `moves=[]` (with `pgn=` empty) for a game that ended
  // before its first move.
  const moves = parseMoves(typeof search.moves === 'string' ? search.moves : undefined);
  const game =
    moves && moves.length > 0 ? { moves, startingFen: fen } : pgn ? readRecallPgn(pgn, fen) : null;

  // Nothing to replay: send the user back to setup instead of rendering a
  // broken review.
  if (!game) {
    redirect(`/${locale}/practice/recall`);
  }

  const playerColor = search.color === 'black' ? 'black' : 'white';
  const offset = typeof search.offset === 'string' ? parseInt(search.offset, 10) || 0 : 0;
  const gameId = typeof search.gameId === 'string' ? search.gameId : undefined;
  // On for the finished-game recall link, off for every other entry — see
  // parseAutoOpponentParam.
  const initialAutoOpponent = parseAutoOpponentParam(search.autoOpponent);
  // Where the summary's back link returns to (the mid-game recall entry sets
  // this to the live game's URL). Untrusted input — `sanitizeNext` rejects
  // anything that is not a same-origin absolute path, and the summary falls
  // back to its default back link when absent.
  const returnTo =
    sanitizeNext(typeof search.returnTo === 'string' ? search.returnTo : undefined) ?? undefined;

  return (
    <RecallSessionClient
      locale={locale}
      moves={game.moves}
      playerColor={playerColor}
      initialOffset={offset}
      initialAutoOpponent={initialAutoOpponent}
      startingFen={game.startingFen}
      gameId={gameId}
      returnTo={returnTo}
      breadcrumbItems={[
        { label: t('navigation.practice'), href: '/practice' },
        { label: t('recall.title'), href: '/practice/recall' },
        { label: t('recall.session') },
      ]}
    />
  );
}
