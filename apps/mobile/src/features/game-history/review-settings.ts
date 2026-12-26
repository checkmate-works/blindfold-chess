import { formatChangeLogMoveLabel } from "@blindfold-chess/features/game-play";
import {
  hidesAnyPiece,
  playSettingsAtHalfMove,
  type GamePlaySettings,
  type PlaySettingsChangeEntry,
} from "@blindfold-chess/features/game-record";

import type { ReviewedGame } from "./reviewed-game";

type PlayedSettings = Pick<ReviewedGame, "playSettings" | "playSettingsLog">;

/**
 * The display settings the player had at `ply`: those the game started
 * under with every change made up to that position. Undefined for a game
 * whose settings were not recorded, which can only be shown in full.
 */
export function playedSettingsAt(
  { playSettings, playSettingsLog }: PlayedSettings,
  ply: number,
): GamePlaySettings | undefined {
  return playSettings
    ? playSettingsAtHalfMove(playSettings, playSettingsLog, ply)
    : undefined;
}

/**
 * Whether the game hid or disguised a piece at any point, so that showing
 * it as it was played differs from showing it in full somewhere: only then
 * is there a choice between the two to offer. A change made at a move later
 * taken back can be anchored past the game's last move, a position the
 * review never shows, and does not count.
 */
export function hidPiecesAtAnyPoint(
  game: PlayedSettings & Pick<ReviewedGame, "moves">,
): boolean {
  const plies = [0, ...(game.playSettingsLog ?? []).map((e) => e.atMoveIndex)];
  return plies.some((ply) => {
    if (ply > game.moves.length) return false;
    const settings = playedSettingsAt(game, ply);
    return settings !== undefined && hidesAnyPiece(settings);
  });
}

/**
 * One display setting as the review lists it: the i18n keys of its label
 * and of its value. The labels and values are the settings screen's own
 * (`settings.board.*`, as `difficultySettingRows` draws them), so a game's
 * record reads in the words the player chose them in.
 */
export type SettingLine = {
  id: SettingLineId;
  labelKey: string;
  valueKey: string;
};

export type SettingLineId =
  | "boardVisibility"
  | "pieceVisibility"
  | "pieceShapeMode"
  | "pieceColors"
  | "pawnHideMode";

/**
 * The piece-visibility choice the two stored flags make, as the settings
 * screen offers it. Hiding both sides is not one of its choices but can be
 * stored, so it has a value of its own here.
 */
function pieceVisibilityKey(settings: GamePlaySettings): string {
  const { showOwnPieces, showOpponentPieces } = settings;
  // settings.board.pieceVisibilityModes.{all,own,opponent}
  if (showOwnPieces && showOpponentPieces) {
    return "settings.board.pieceVisibilityModes.all";
  }
  if (showOwnPieces) return "settings.board.pieceVisibilityModes.own";
  if (showOpponentPieces) return "settings.board.pieceVisibilityModes.opponent";
  return "gameHistory.review.settings.noPieces";
}

/**
 * The display settings a game was played under, in the settings screen's
 * order: the board, which pieces, stones, colour, pawns.
 */
export function settingLines(settings: GamePlaySettings): SettingLine[] {
  return [
    {
      id: "boardVisibility",
      labelKey: "settings.board.boardVisibility",
      // settings.board.boardVisibilities.{always,peek,never}
      valueKey: `settings.board.boardVisibilities.${settings.boardVisibility}`,
    },
    {
      id: "pieceVisibility",
      labelKey: "settings.board.pieceVisibility",
      valueKey: pieceVisibilityKey(settings),
    },
    {
      id: "pieceShapeMode",
      labelKey: "settings.board.showAsStones",
      // settings.board.pieceShapeModes.{normal,circles-all,circles-own,circles-opponent}
      valueKey: `settings.board.pieceShapeModes.${settings.pieceShapeMode}`,
    },
    {
      id: "pieceColors",
      labelKey: "settings.board.pieceColor",
      // settings.board.pieceColorModes.{normal,white-only,black-only}
      valueKey: `settings.board.pieceColorModes.${settings.pieceColors}`,
    },
    {
      id: "pawnHideMode",
      labelKey: "settings.board.hidePawns",
      // settings.board.pawnHideModes.{none,all,own,opponent}
      valueKey: `settings.board.pawnHideModes.${settings.pawnHideMode}`,
    },
  ];
}

/** One setting that changed: its label, and its values before and after. */
export type SettingChange = {
  id: SettingLineId;
  labelKey: string;
  fromKey: string;
  toKey: string;
};

/** The changes made at one point of the game. */
export type SettingChangePoint = {
  /** Half-moves played when the change was made: the ply to show. */
  atMoveIndex: number;
  /**
   * The move it came after, numbered as the move list numbers it
   * ("12." for White's, "12..." for Black's), or null before the first move.
   */
  moveLabel: string | null;
  changes: SettingChange[];
};

/**
 * The mid-game changes of a game's display settings, one point per move
 * they were made at, each listing the settings whose shown value changed
 * there. Compared line by line, a change of both piece flags at once (as
 * the settings screen's one piece-visibility choice makes it) reads as the
 * one change the player made, and a change that set a value it already had
 * reads as none.
 *
 * The settings at each point are folded as the rank requirements fold them
 * (`playSettingsAtHalfMove`), so what the review says the player saw is what
 * was graded. A change made at a move a take-back later removed stays
 * listed under the move it was made at: it happened, and it is graded.
 */
export function settingChangePoints(
  settings: GamePlaySettings,
  log: readonly PlaySettingsChangeEntry[] | undefined,
  startingFen: string | undefined,
): SettingChangePoint[] {
  if (!log || log.length === 0) return [];
  const anchors = [...new Set(log.map((e) => e.atMoveIndex))].sort(
    (a, b) => a - b,
  );
  const points: SettingChangePoint[] = [];
  for (const atMoveIndex of anchors) {
    const before = settingLines(
      playSettingsAtHalfMove(settings, log, atMoveIndex - 1),
    );
    const after = settingLines(
      playSettingsAtHalfMove(settings, log, atMoveIndex),
    );
    const changes = after.flatMap((line, i): SettingChange[] =>
      line.valueKey === before[i].valueKey
        ? []
        : [
            {
              id: line.id,
              labelKey: line.labelKey,
              fromKey: before[i].valueKey,
              toKey: line.valueKey,
            },
          ],
    );
    if (changes.length === 0) continue;
    points.push({
      atMoveIndex,
      moveLabel: formatChangeLogMoveLabel(atMoveIndex, startingFen),
      changes,
    });
  }
  return points;
}
