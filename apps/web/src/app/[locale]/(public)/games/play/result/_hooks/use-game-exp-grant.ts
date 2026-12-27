'use client';

import { useEffect, useRef, useState } from 'react';

import type { ExpInfo } from '@blindfold-chess/features/exp';
import type { GameStats } from '@blindfold-chess/features/game-record';

import type { GrantedRank } from '@/lib/db/data/ranks';
import type { Game } from '@/lib/games/saved-game-types';

import { reportGameResult } from '../../_lib/report-game-result';

type Options = {
  gameId: string;
  game: Game;
  stats: GameStats;
  /** Whether the viewer is signed in. Guests never trigger a grant. */
  isAuthenticated: boolean;
  /**
   * Exp already resolved server-side from the game id (a revisit / reload).
   * When present, the grant has already happened and no action call is made —
   * the value is shown as-is.
   */
  initialExp: ExpInfo | null;
};

type GameExpGrant = {
  /** The Exp to display: the server-resolved value, or the fresh grant's. */
  exp: ExpInfo | null;
  /** Ranks this screen's report granted, for the achievement modal. */
  grantedRanks: GrantedRank[];
};

/**
 * Triggers the one-time AI-game result report from the result screen and
 * returns the Exp to display plus any rank the report granted.
 *
 * AI games live only in localStorage, so the grant must originate client-side
 * once the finished game is loaded. The `savedRef` guard plus the server-side
 * idempotency on (source, gameId) keep this to exactly one effective grant per
 * game, even across the effect re-running or the screen being revisited.
 *
 * No grant is attempted for guests, for games with no player moves, or when
 * `initialExp` was already resolved server-side (a reload of a granted game).
 *
 * A won game carries its rank evidence, as the in-play report does. Usually
 * the in-play report has already been made and this one is a no-op, but this
 * is the report that counts for a win whose in-play report never happened: a
 * game won signed out by a player who has since signed in, or one whose
 * in-play report failed.
 */
export function useGameExpGrant({
  gameId,
  game,
  stats,
  isAuthenticated,
  initialExp,
}: Options): GameExpGrant {
  const [exp, setExp] = useState<ExpInfo | null>(initialExp);
  const [grantedRanks, setGrantedRanks] = useState<GrantedRank[]>([]);
  const savedRef = useRef(false);

  useEffect(() => {
    if (savedRef.current) return;
    if (!isAuthenticated || initialExp || stats.totalMoves <= 0) return;
    savedRef.current = true;

    const result = game.status === 'win' ? 'win' : game.status === 'loss' ? 'loss' : 'draw';
    void reportGameResult({
      gameId,
      evidence: {
        result,
        playSettings: game.gamePreferences,
        changeLog: game.preferenceChangeLog,
        operationLogs: game.operationLogs,
        operationTotals: game.operationTotals,
        moveCount: game.moves.length,
        startingFen: game.startingFen,
        setupPlies: game.setupPlies,
      },
      engine: game.engineConfig,
      stats,
      reporter: 'useGameExpGrant',
    }).then((grant) => {
      if (grant?.exp) setExp(grant.exp);
      if (grant && grant.grantedRanks.length > 0) setGrantedRanks(grant.grantedRanks);
    });
  }, [gameId, game, stats, isAuthenticated, initialExp]);

  return { exp, grantedRanks };
}
