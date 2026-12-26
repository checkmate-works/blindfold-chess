import type { BlindfoldDisplaySettings } from '@blindfold-chess/features/board-display';
import {
  foldPlaySettingsToDisplay,
  gameUsedNotablePlaySettings,
  playSettingsAtHalfMove,
  playSettingsToThumbnailDisplay,
} from '@blindfold-chess/features/game-record';
import type { Side } from '@blindfold-chess/types';

import type { GamePlaySettings, PlaySettingsChangeEntry } from './saved-game-types';

// The folds the app's timeline draws with too live in the package.
export { foldPlaySettingsToDisplay, playSettingsToThumbnailDisplay };

/**
 * Same fold as {@link playSettingsToThumbnailDisplay}, but at a specific
 * position rather than only the game's start-of-game snapshot — for a replay
 * *animation* that must show what the player saw at each half-move, not just
 * how the game began. A game that started sighted and was later hidden (or
 * vice versa) needs this: the snapshot alone would say "nothing to reflect"
 * and render every frame as a plain board, contradicting whatever the mid-game
 * change actually showed.
 *
 * The notability gate is therefore {@link gameUsedNotablePlaySettings}
 * (snapshot OR log), not {@link playSettingsAreNotable} (snapshot only) —
 * using the narrower gate here would wrongly return null for a
 * plain-start-then-hidden game.
 *
 */
export function playSettingsDisplayAtHalfMove(
  playSettings: GamePlaySettings | null | undefined,
  playSettingsLog: PlaySettingsChangeEntry[] | null | undefined,
  playerColor: Side,
  halfMovesShown: number
): BlindfoldDisplaySettings | null {
  if (!playSettings || !gameUsedNotablePlaySettings(playSettings, playSettingsLog)) return null;

  const at = playSettingsAtHalfMove(playSettings, playSettingsLog, halfMovesShown);
  return foldPlaySettingsToDisplay(at, playerColor);
}
