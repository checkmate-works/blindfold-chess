import type { AiGameStart } from "@blindfold-chess/features/ai-game";
import {
  getStartingFen,
  validateFen,
  validateMoveSequence,
} from "@blindfold-chess/features/chess-core";
import { type Result, err, ok } from "@blindfold-chess/features/utils";

/**
 * Route params that carry where an AI game starts, from the screen that
 * chose it (a guide's link card, an opening, a pasted PGN, a set-up
 * position) through the setup screen to the session: `fen`, the starting
 * position (absent: the standard one), and `moves`, the SAN already played
 * from it as a JSON array (absent: none). The shape is the web's play URL
 * (`/games/play?fen=&moves=`), so both platforms speak the same contract.
 *
 * The start travels as route params rather than through a store or
 * AsyncStorage: a store would still hold the previous start when a screen is
 * opened again, and would be empty after a deep link. On native, Expo Router
 * keeps params in the navigation state, so a long PGN meets no URL length
 * limit. This file is the only place the params are written and read, and it
 * stays free of device modules so the web preview loads it as is.
 */
export type AiGameStartParams = { fen?: string; moves?: string };

/** Why route params do not make a start the game can be played from. */
export type StartParamsError = "invalidFen" | "invalidMoves";

/** Only the params a non-standard start needs; the standard start sends none. */
export function encodeStartParams(start: AiGameStart): AiGameStartParams {
  return {
    ...(start.startingFen ? { fen: start.startingFen } : {}),
    ...(start.moves.length > 0 ? { moves: JSON.stringify(start.moves) } : {}),
  };
}

/**
 * Reads the start back from route params, checked in full: params can come
 * from outside the app (a deep link, a guide's link), so anything is
 * possible. No params at all is the standard start (`moves: []`). A `fen`
 * chess.js rejects, `moves` that is not a JSON array of strings, or a move
 * that is not legal in turn from the start (`validateMoveSequence`) is a
 * failure, never quietly the standard start: the caller tells the player
 * the start could not be read. A param given twice reaches here as an array
 * (Expo Router's way with a repeated query key) and fails too, since there
 * is no telling which one was meant. The moves come back as chess.js writes
 * them, so the session compares and saves the same spelling.
 */
export function decodeStartParams(params: {
  fen?: string | string[];
  moves?: string | string[];
}): Result<AiGameStart, StartParamsError> {
  const { fen, moves: rawMoves } = params;
  if (Array.isArray(fen)) return err("invalidFen");
  if (fen !== undefined && !validateFen(fen)) return err("invalidFen");
  if (Array.isArray(rawMoves)) return err("invalidMoves");

  const parsed = rawMoves === undefined ? [] : parseMoveList(rawMoves);
  if (!parsed) return err("invalidMoves");
  const checked = validateMoveSequence(fen ?? getStartingFen(), parsed);
  if (!checked.valid) return err("invalidMoves");

  return ok({
    ...(fen !== undefined ? { startingFen: fen } : {}),
    moves: checked.validMoves,
  });
}

function parseMoveList(raw: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) &&
      parsed.every((move): move is string => typeof move === "string")
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/**
 * The half-moves of a game played over the board, after the `setupPlies`
 * it started with (an opening's line or a PGN's moves, already on the board
 * when the game began). The player played none of those, so every "has the
 * game been played yet" question goes through this count: a game started
 * from an opening and left before any move is not a game to recall, review,
 * publish or count, and taking back must stop where the game began.
 */
export function playedPlies(game: {
  readonly moves: readonly unknown[];
  readonly setupPlies?: number;
}): number {
  return Math.max(0, game.moves.length - (game.setupPlies ?? 0));
}

/** The `setupPlies` a start sets up: its moves, or none (undefined). */
export function setupPliesOf(start: AiGameStart): number | undefined {
  return start.moves.length > 0 ? start.moves.length : undefined;
}
