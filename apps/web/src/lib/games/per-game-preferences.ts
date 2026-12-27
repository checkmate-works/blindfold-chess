import { isOneOf } from '@blindfold-chess/features/common';
import {
  PAWN_HIDE_MODES,
  PIECE_COLOR_MODES as PIECE_COLORS,
  PIECE_SHAPE_MODES,
} from '@blindfold-chess/types';

import type {
  GamePreferences,
  PerGamePreferences,
} from '@/app/[locale]/_contexts/GamePreferencesContext';

import { DEFAULT_AI_REPLY_DURATION, isAiReplyDuration } from './ai-reply-duration';
import { isBoardVisibility, legacyToBoardVisibility } from './board-visibility';
import { MOVE_INPUT_MODES } from './move-input-modes';

/**
 * Safe defaults applied when a per-game preferences object is missing a field
 * or carries an invalid value. The boolean / enum choices here mirror the
 * historical behaviour ("highlight the last move", "show all pieces", "normal
 * pieces") so a legacy record that predates a given field reads back as if
 * that field had always been on.
 *
 * `boardVisibility: 'peek'` matches `DEFAULT_BOARD_VISIBILITY` and preserves
 * the pre-three-state behaviour of "the board can be peeked at". The
 * `moveInputMode` default is intentionally the lowest-affordance choice
 * (`text`) so a partially-migrated record never silently enables a UI
 * affordance the player did not opt into.
 */
export const DEFAULT_PER_GAME_PREFERENCES: PerGamePreferences = {
  boardVisibility: 'peek',
  highlightLastMove: true,
  showPieceDestinations: true,
  showOwnPieces: true,
  showOpponentPieces: true,
  pieceShapeMode: 'normal',
  pieceColors: 'normal',
  pawnHideMode: 'none',
  moveInputMode: 'text',
  aiReplyDuration: DEFAULT_AI_REPLY_DURATION,
};

/**
 * Normalize an arbitrary value into a complete, type-safe
 * {@link PerGamePreferences}. Used at every read boundary that turns a
 * persisted blob (localStorage, URL `gamePrefs`) into the in-app shape so
 * downstream code can rely on every key being present and valid.
 *
 * Semantics:
 * - `undefined` / `null` / non-object input → `undefined` (no snapshot).
 *   Pre-Phase-1 games that never recorded a per-game snapshot stay snapshot-less.
 * - Object input → a fully populated {@link PerGamePreferences}, with:
 *   - legacy `showBoardButtonInGame: boolean` mapped to `boardVisibility` via
 *     {@link legacyToBoardVisibility} (the legacy key is dropped from the result);
 *   - existing valid `boardVisibility` preserved as-is;
 *   - missing or invalid fields filled from `defaults`.
 *
 * `defaults` lets the caller substitute the user's current global preferences
 * for missing fields (more user-friendly than hard-coded fallbacks). When
 * omitted, the conservative {@link DEFAULT_PER_GAME_PREFERENCES} are used —
 * sufficient on its own for the saved-game and URL parsing paths, both of
 * which run before any user-level preferences are available.
 */
export function normalisePerGamePreferences(
  raw: unknown,
  defaults: PerGamePreferences = DEFAULT_PER_GAME_PREFERENCES
): PerGamePreferences | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object') return { ...defaults };

  const p = raw as Record<string, unknown>;

  let boardVisibility = defaults.boardVisibility;
  if (isBoardVisibility(p.boardVisibility)) {
    boardVisibility = p.boardVisibility;
  } else if (typeof p.showBoardButtonInGame === 'boolean') {
    boardVisibility = legacyToBoardVisibility(p.showBoardButtonInGame);
  }

  return {
    boardVisibility,
    highlightLastMove:
      typeof p.highlightLastMove === 'boolean' ? p.highlightLastMove : defaults.highlightLastMove,
    showPieceDestinations:
      typeof p.showPieceDestinations === 'boolean'
        ? p.showPieceDestinations
        : defaults.showPieceDestinations,
    showOwnPieces: typeof p.showOwnPieces === 'boolean' ? p.showOwnPieces : defaults.showOwnPieces,
    showOpponentPieces:
      typeof p.showOpponentPieces === 'boolean'
        ? p.showOpponentPieces
        : defaults.showOpponentPieces,
    pieceShapeMode: isOneOf(PIECE_SHAPE_MODES, p.pieceShapeMode)
      ? p.pieceShapeMode
      : defaults.pieceShapeMode,
    pieceColors: isOneOf(PIECE_COLORS, p.pieceColors) ? p.pieceColors : defaults.pieceColors,
    pawnHideMode: isOneOf(PAWN_HIDE_MODES, p.pawnHideMode) ? p.pawnHideMode : defaults.pawnHideMode,
    moveInputMode: isOneOf(MOVE_INPUT_MODES, p.moveInputMode)
      ? p.moveInputMode
      : defaults.moveInputMode,
    aiReplyDuration: isAiReplyDuration(p.aiReplyDuration)
      ? p.aiReplyDuration
      : defaults.aiReplyDuration,
  };
}

/**
 * The preferences in effect for one game: its own snapshot over the player's
 * global ones, which also keep every setting that is not per-game.
 *
 * The fields read with `??` were added to {@link PerGamePreferences} after
 * games had been saved without them, so an old record can lack them although
 * the type says otherwise; the global value stands in until the player changes
 * the setting in that game.
 */
export function mergePerGamePreferences(
  global: GamePreferences,
  perGame: PerGamePreferences | undefined
): GamePreferences {
  if (!perGame) return global;
  return {
    ...global,
    boardVisibility: perGame.boardVisibility ?? global.boardVisibility,
    highlightLastMove: perGame.highlightLastMove,
    showPieceDestinations: perGame.showPieceDestinations ?? global.showPieceDestinations,
    showOwnPieces: perGame.showOwnPieces,
    showOpponentPieces: perGame.showOpponentPieces,
    pieceShapeMode: perGame.pieceShapeMode,
    pieceColors: perGame.pieceColors,
    pawnHideMode: perGame.pawnHideMode ?? global.pawnHideMode,
    moveInputMode: perGame.moveInputMode ?? global.moveInputMode,
    aiReplyDuration: perGame.aiReplyDuration ?? global.aiReplyDuration,
  };
}

/**
 * Read the `gamePrefs` URL param (a JSON {@link PerGamePreferences}) that the
 * new-game forms hand to the play route, and that "Play again" hands back to
 * the forms. Goes through {@link normalisePerGamePreferences}, so a link with
 * a legacy field or a value this version does not know reads like the
 * equivalent current one. Undefined when the param is absent or not JSON.
 */
export function parseGamePrefsUrlParam(
  raw: string | null,
  defaults?: PerGamePreferences
): PerGamePreferences | undefined {
  if (!raw) return undefined;
  try {
    return normalisePerGamePreferences(JSON.parse(raw), defaults);
  } catch {
    return undefined;
  }
}
