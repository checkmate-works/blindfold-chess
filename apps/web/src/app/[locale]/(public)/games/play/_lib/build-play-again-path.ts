import { STARTING_FEN } from '@blindfold-chess/features/chess-core/fen';
import type { Side } from '@blindfold-chess/types';

import { type EngineConfig, engineConfigToUrlParams } from '@/lib/engines';

import type { PerGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

type Params = {
  locale: string;
  playerSide: Side;
  engineConfig: EngineConfig;
  /**
   * The per-game settings the game was started with (not the effective ones
   * after mid-game changes): the setup the player chose, which is what the
   * form held when the game began. Omitted for a game saved without one.
   */
  playSettings: PerGamePreferences | undefined;
  /** Custom starting position; undefined (or the standard one) for a normal start. */
  startingFen: string | undefined;
  /** The moves pre-played at setup (an opening line or pasted PGN). */
  setupMoves: readonly string[];
};

/**
 * The new-game setup that "Play again" opens: the form for the way this game
 * began, prefilled with its side, engine + level and per-game settings, so the
 * player starts the next game in one tap or adjusts first. It never starts a
 * game directly — as on the mobile app, it goes back to the setup.
 *
 * - A game that began from a line (`setupMoves`) reopens the PGN form with
 *   that line, from its custom position if it had one.
 * - A game from a custom position alone reopens the position editor on it;
 *   that form takes the side from the position, so no `color` is sent.
 * - Anything else opens the standard form.
 *
 * The params are the ones the play route itself reads (`color`, the engine
 * params, `gamePrefs`, `moves`, `fen`), so each form parses them the same way.
 */
export function buildPlayAgainPath({
  locale,
  playerSide,
  engineConfig,
  playSettings,
  startingFen,
  setupMoves,
}: Params): string {
  const customFen = startingFen && startingFen !== STARTING_FEN ? startingFen : undefined;
  const params = new URLSearchParams(engineConfigToUrlParams(engineConfig));
  if (playSettings) params.set('gamePrefs', JSON.stringify(playSettings));

  if (setupMoves.length > 0) {
    params.set('moves', JSON.stringify(setupMoves));
    params.set('color', playerSide);
    if (customFen) params.set('fen', customFen);
    return `/${locale}/games/new/pgn?${params.toString()}`;
  }
  if (customFen) {
    params.set('fen', customFen);
    return `/${locale}/games/new/position?${params.toString()}`;
  }
  params.set('color', playerSide);
  return `/${locale}/games/new/standard?${params.toString()}`;
}
