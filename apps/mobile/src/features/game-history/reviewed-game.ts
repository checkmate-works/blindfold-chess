import { generatePgn } from "@blindfold-chess/features/chess-core";
import type { PlayerResult } from "@blindfold-chess/features/ai-game";
import {
  isMoveOperationLog,
  isOperationTotals,
  normalizePlaySettings,
  normalizePlaySettingsLog,
  winnerSide,
  type GamePlaySettings,
  type MoveOperationLog,
  type OperationTotals,
  type PlaySettingsChangeEntry,
} from "@blindfold-chess/features/game-record";
import type { MobileSharedGameDetail } from "@blindfold-chess/features/mobile-api";
import type { Side } from "@blindfold-chess/types";

import type { SavedGame } from "./game-history";

/**
 * A game as its review (`GameReview`) reads it, whatever it was kept as: a
 * game saved on the device (`reviewedGameOfSaved`) or a game a member
 * published, as the server sends it (`reviewedGameOfShared`). Only what the
 * board, the move list and the records under them draw is here; what a
 * screen says about the opponent (the engine's level, its Elo) or does with
 * the game stays with that screen.
 *
 * Every record is optional: a game kept before a record was kept, or whose
 * record could not be read, is still reviewed, and each section says what it
 * lacks.
 */
export type ReviewedGame = {
  /** SAN moves from the start position (or `startingFen`). */
  moves: string[];
  startingFen?: string;
  /**
   * How many leading `moves` were set up rather than played: an opening line
   * or a pasted PGN the game started from. `operationLogs` has no entry for
   * them, so the per-move records start after them. Absent for none.
   */
  setupPlies?: number;
  playerColor: Side;
  /** Absent while the game is in progress. */
  result?: PlayerResult;
  /** One log per move the player played (after `setupPlies`), in order. */
  operationLogs?: MoveOperationLog[];
  /** The game's lifetime counters, which a take-back cannot shrink. */
  operationTotals?: OperationTotals;
  /** The display settings the game started under. */
  playSettings?: GamePlaySettings;
  /** Every mid-game change of those settings, in order. */
  playSettingsLog?: PlaySettingsChangeEntry[];
  /** ISO timestamp the review dates the game by, and its PGN's `Date`. */
  playedAt: string;
};

/**
 * A game saved on the device, for its review. Its records were checked when
 * it was read from storage, so they are taken as they are.
 */
export function reviewedGameOfSaved(game: SavedGame): ReviewedGame {
  return {
    moves: game.moves,
    startingFen: game.startingFen,
    ...(game.setupPlies !== undefined ? { setupPlies: game.setupPlies } : {}),
    playerColor: game.playerColor,
    result: game.result,
    operationLogs: game.operationLogs,
    operationTotals: game.operationTotals,
    playSettings: game.playSettings,
    playSettingsLog: game.playSettingsLog,
    playedAt: game.finishedAt,
  };
}

/** What of a published game, as the server sends it, its review reads. */
export type SharedGameRecord = Pick<
  MobileSharedGameDetail,
  | "moves"
  | "startingFen"
  | "setupPlies"
  | "playerColor"
  | "result"
  | "operationLogs"
  | "operationTotals"
  | "playSettings"
  | "playSettingsLog"
  | "createdAt"
>;

/**
 * A published game, for its review. Its records arrive untyped (the
 * publisher's device wrote them), so each is checked with the guards every
 * surface shares, and one that cannot be read is dropped while the game is
 * still drawn: the board and the moves do not depend on it, and its section
 * then says it was not recorded.
 *
 * The per-move records are kept or dropped as a whole, since they are
 * matched to the moves by their position in the list: dropping one bad entry
 * would move every later record onto the wrong move. A settings change log
 * keeps its readable entries, each of which names its own move.
 */
export function reviewedGameOfShared(game: SharedGameRecord): ReviewedGame {
  const logs = game.operationLogs;
  const settingsLog = normalizePlaySettingsLog(
    game.playSettingsLog,
    game.moves.length,
  );
  return {
    moves: game.moves,
    startingFen: game.startingFen ?? undefined,
    setupPlies: isPositiveInteger(game.setupPlies)
      ? game.setupPlies
      : undefined,
    playerColor: game.playerColor,
    result: game.result,
    operationLogs:
      Array.isArray(logs) && logs.every(isMoveOperationLog) ? logs : undefined,
    operationTotals: isOperationTotals(game.operationTotals)
      ? game.operationTotals
      : undefined,
    playSettings: normalizePlaySettings(game.playSettings) ?? undefined,
    playSettingsLog: settingsLog ?? undefined,
    playedAt: game.createdAt,
  };
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

const PGN_RESULT_IN_PROGRESS = "*";

/** PGN result token for the player's result and colour. */
function resultToken(game: Pick<ReviewedGame, "result" | "playerColor">) {
  if (game.result === undefined) return PGN_RESULT_IN_PROGRESS;
  const winner = winnerSide(game.result, game.playerColor);
  if (winner === null) return "1/2-1/2";
  return winner === "white" ? "1-0" : "0-1";
}

/**
 * The game as PGN with real headers: chess.js fills the seven required tags
 * with "?" placeholders, so those are replaced with the date, the players
 * and the result; `SetUp` / `FEN` from a custom start are kept. The names
 * are the screen's (the player and the engine as it describes them).
 */
export function reviewedGamePgn(
  game: ReviewedGame,
  names: { player: string; opponent: string },
): string {
  const generated = generatePgn(game.moves, game.startingFen);
  if (!generated.ok) return game.moves.join(" ");
  const lines = generated.value.split("\n");
  const kept = lines.filter((l) => /^\[(SetUp|FEN) /.test(l));
  const movetext = lines
    .filter((l) => !l.startsWith("["))
    .join(" ")
    .trim()
    .replace(/\s*\*$/, "");
  const result = resultToken(game);
  const date = game.playedAt.slice(0, 10).replace(/-/g, ".");
  const [white, black] =
    game.playerColor === "white"
      ? [names.player, names.opponent]
      : [names.opponent, names.player];
  return [
    `[Date "${date}"]`,
    `[White "${white}"]`,
    `[Black "${black}"]`,
    `[Result "${result}"]`,
    ...kept,
    "",
    `${movetext} ${result}`,
  ].join("\n");
}
