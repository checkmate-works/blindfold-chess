import type { GamePreferences } from "@blindfold-chess/features/game-preferences";
import type {
  GamePlaySettings,
  OperationTotals,
  PlaySettingsChangeEntry,
} from "@blindfold-chess/features/game-record";

import type { PlayerResult } from "./types";

/**
 * What a won game tells the server about the 1kyu and 1dan game
 * requirements, as `POST /games/results` takes it (`rankEvidence`).
 *
 * @description
 * The server grades these facts with the shared predicates
 * (`gameWinStepKeys`): 1kyu asks for a win whose start-of-game settings hide
 * something, 1dan for a win from the standard start with the board never
 * set to "always visible" — at the start or by any change in the game — and
 * at most a few peeks over the game's whole life. So the report has to carry
 * what the game started with, every change made to it mid-game, and the
 * peek totals that undo cannot shrink; leaving any of them out would let a
 * game look more blindfolded than it was.
 */
export type RankEvidenceReport = {
  /**
   * Half-moves of the whole game, the set-up ones included: bounds where a
   * settings change may be anchored, which counts the same way.
   */
  readonly moveCount: number;
  readonly playSettings: GamePlaySettings;
  readonly playSettingsLog: readonly PlaySettingsChangeEntry[];
  readonly operationTotals: OperationTotals;
  /** A guide's position; null for the standard start. */
  readonly startingFen: string | null;
  /**
   * How many of the game's first moves were on the board before it began
   * (an opening's line, a PGN's moves); null for none. 1dan asks for a win
   * from the standard start with nothing set up (`startedFromStandardPosition`
   * on the server), since a game handed its opening was not played from the
   * first move blindfolded, so leaving it out would let such a game count.
   */
  readonly setupPlies: number | null;
};

/** The display settings of a preferences object: what a game is graded on. */
export function playSettingsOf(
  preferences: Pick<GamePreferences, keyof GamePlaySettings>,
): GamePlaySettings {
  return {
    boardVisibility: preferences.boardVisibility,
    showOwnPieces: preferences.showOwnPieces,
    showOpponentPieces: preferences.showOpponentPieces,
    pieceShapeMode: preferences.pieceShapeMode,
    pieceColors: preferences.pieceColors,
    pawnHideMode: preferences.pawnHideMode,
  };
}

/**
 * The change-log entries for one mid-game edit: one per display setting
 * whose value differs between `before` and `after`, anchored at
 * `atMoveIndex` (the half-moves played when it was made). Settings outside
 * the display subset (input mode, last-move highlight) are not graded and
 * leave no entry; neither does an edit that changes nothing.
 */
export function playSettingsChanges(
  before: GamePlaySettings,
  after: GamePlaySettings,
  atMoveIndex: number,
): PlaySettingsChangeEntry[] {
  const entries: PlaySettingsChangeEntry[] = [];
  if (before.boardVisibility !== after.boardVisibility) {
    entries.push({
      atMoveIndex,
      key: "boardVisibility",
      to: after.boardVisibility,
    });
  }
  if (before.showOwnPieces !== after.showOwnPieces) {
    entries.push({
      atMoveIndex,
      key: "showOwnPieces",
      to: after.showOwnPieces,
    });
  }
  if (before.showOpponentPieces !== after.showOpponentPieces) {
    entries.push({
      atMoveIndex,
      key: "showOpponentPieces",
      to: after.showOpponentPieces,
    });
  }
  if (before.pieceShapeMode !== after.pieceShapeMode) {
    entries.push({
      atMoveIndex,
      key: "pieceShapeMode",
      to: after.pieceShapeMode,
    });
  }
  if (before.pieceColors !== after.pieceColors) {
    entries.push({ atMoveIndex, key: "pieceColors", to: after.pieceColors });
  }
  if (before.pawnHideMode !== after.pawnHideMode) {
    entries.push({ atMoveIndex, key: "pawnHideMode", to: after.pawnHideMode });
  }
  return entries;
}

/**
 * The evidence to send with a finished game, or undefined when there is
 * none to send.
 *
 * Only a win is graded, so nothing else carries it. A win without its
 * start-of-game snapshot or its peek totals — a game saved before the app
 * kept them, then resumed — carries none either: its snapshot would have to
 * be taken at the resume, after whatever the earlier part of the game was
 * played under, and its peeks before the resume are only partly known. Such
 * a game still earns its Exp; it just cannot count toward a rank.
 *
 * A change made at a later move and then taken back by an undo is anchored
 * past the game's final length. Such an entry is brought back to the last
 * move: the board was revealed during the game, and that is what the grading
 * reads. The server does the same (`parseGameWinEvidence`), so this only keeps
 * the report already in the shape it is graded in.
 */
export function buildRankEvidence({
  result,
  moveCount,
  playSettings,
  playSettingsLog,
  operationTotals,
  startingFen,
  setupPlies,
}: {
  readonly result: PlayerResult;
  readonly moveCount: number;
  readonly playSettings: GamePlaySettings | undefined;
  readonly playSettingsLog: readonly PlaySettingsChangeEntry[];
  readonly operationTotals: OperationTotals | undefined;
  readonly startingFen: string | undefined;
  /** The game's set-up moves; undefined for none. */
  readonly setupPlies: number | undefined;
}): RankEvidenceReport | undefined {
  if (result !== "win" || !playSettings || !operationTotals) return undefined;
  return {
    moveCount,
    playSettings,
    playSettingsLog: playSettingsLog.map((entry) =>
      entry.atMoveIndex > moveCount
        ? { ...entry, atMoveIndex: moveCount }
        : entry,
    ),
    operationTotals,
    startingFen: startingFen ?? null,
    setupPlies: setupPlies ?? null,
  };
}
