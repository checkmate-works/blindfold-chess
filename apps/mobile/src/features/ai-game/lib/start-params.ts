import type { AiGameStart } from "@blindfold-chess/features/ai-game";
import {
  ChessGameManager,
  getFenAfterMoves,
  getStartingFen,
  isBlackToMoveFromFen,
  validateFen,
  validateMoveSequence,
} from "@blindfold-chess/features/chess-core";
import { type Result, err, ok } from "@blindfold-chess/features/utils";
import {
  type AlgebraicNotation,
  SIDES,
  type Side,
} from "@blindfold-chess/types";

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

/** The setup screen's params: a start, and the colour its game begins with. */
export type SetupParams = AiGameStartParams & { color?: Side };

/** What of a game, played or published, a new game can be started from. */
export type GameToStartFrom = {
  /** SAN, those set up before the game included. */
  readonly moves: readonly string[];
  /** Absent, null or the standard position for a standard start. */
  readonly startingFen?: string | null;
  readonly playerColor: Side;
};

/**
 * The setup screen's params for a new game that starts where `game` stood
 * after its first `plies` half-moves, on the same side. The standard start
 * sends none, the colour included: the setup screen then opens as it does
 * from the play tab, with the player's saved colour. A record that spells
 * out the standard position as its `startingFen` is a standard start too.
 */
function setupParamsAt(game: GameToStartFrom, plies: number): SetupParams {
  const startingFen =
    game.startingFen && game.startingFen !== getStartingFen()
      ? game.startingFen
      : undefined;
  const params = encodeStartParams({
    startingFen,
    // Records keep their moves as plain strings; `decodeStartParams` checks
    // each of them on the setup screen.
    moves: game.moves.slice(0, plies) as AlgebraicNotation[],
  });
  return params.fen || params.moves
    ? { ...params, color: game.playerColor }
    : {};
}

/**
 * The setup screen's params for playing a game again from where it began:
 * the moves set up before it when there were any (an opening's line, a
 * PGN's), from its own starting position when it had one, and none at all
 * for a standard game. The moves played in the game are never sent.
 */
export function playAgainParams(
  game: GameToStartFrom & { readonly setupPlies?: number },
): SetupParams {
  return setupParamsAt(game, game.setupPlies ?? 0);
}

/**
 * The setup screen's params for a new game from the position of `game` after
 * `ply` half-moves, or null when no game can be started there: at ply 0,
 * where nothing has been played yet, and where the rules have already ended
 * the game (mate, stalemate, a draw by repetition, by the fifty-move rule or
 * by too little material), since the new game would be over as it opened. A
 * resignation is not in the position, so the last position of a resigned
 * game can be played on. The moves are replayed rather than the position
 * alone judged, because a repetition only shows in them; moves that do not
 * replay (a damaged record) make no start.
 */
export function newGameParamsAt(
  game: GameToStartFrom,
  ply: number,
): SetupParams | null {
  if (ply < 1) return null;
  try {
    const manager = new ChessGameManager(game.startingFen ?? undefined);
    for (const move of game.moves.slice(0, ply)) manager.move(move);
    if (manager.isGameOver()) return null;
  } catch {
    return null;
  }
  return setupParamsAt(game, ply);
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

/**
 * The moves a game's row in a list counts ("12 moves"): full moves, a last
 * one only half played counted as one, of what was played in the game. The
 * moves set up before it began are left out: a game started ten moves into
 * an opening and over four moves later was a game of four moves, which is
 * also what the sheet at its end counts.
 *
 * It takes counts rather than a game, so that every row goes through this
 * one function: a game on the device has its list of moves, a published
 * game's summary only their number, with `setupPlies` null when it had none.
 * More set up than there are moves (a summary that does not add up) is no
 * moves, never a negative number.
 */
export function playedMoveCount(plies: {
  /** Every half-move of the game, those set up included. */
  readonly total: number;
  readonly setupPlies?: number | null;
}): number {
  return Math.ceil(Math.max(0, plies.total - (plies.setupPlies ?? 0)) / 2);
}

/** The `setupPlies` a start sets up: its moves, or none (undefined). */
export function setupPliesOf(start: AiGameStart): number | undefined {
  return start.moves.length > 0 ? start.moves.length : undefined;
}

/** What the setup screen shows and starts from, read off its route params. */
export type SetupStart = {
  /** The start to send on to the session; the standard one when unreadable. */
  readonly start: AiGameStart;
  /** The params held a start that could not be read: the screen says so. */
  readonly unreadable: boolean;
  /**
   * The position the game will be played from, after the given moves:
   * shown in the "starting position" section. Undefined for the standard
   * start, whose screen has no such section.
   */
  readonly positionFen: string | undefined;
  /** The given moves' count, shown as "from the position after N"; or none. */
  readonly setupPlies: number | undefined;
  /**
   * The colour a given start's game begins with, kept for this game only
   * and never written to the saved settings: the route's `color` when it
   * names a side (an opening is chosen for one side), else the side to move
   * in `positionFen`. Undefined for the standard start, which takes the
   * player's saved colour.
   */
  readonly positionColor: Side | undefined;
};

/**
 * Reads the setup screen's params (`fen`, `moves`, `color`) into what it
 * shows. A start that does not read opens the standard game and is
 * reported (`unreadable`), never quietly swapped for the standard one; its
 * `color` is ignored with it, as is a `color` that names no side.
 */
export function setupStartOf(params: {
  fen?: string | string[];
  moves?: string | string[];
  color?: string | string[];
}): SetupStart {
  const decoded = decodeStartParams(params);
  const start: AiGameStart = decoded.ok ? decoded.value : { moves: [] };
  const setupPlies = setupPliesOf(start);
  const positionFen =
    start.moves.length > 0
      ? getFenAfterMoves(start.startingFen ?? getStartingFen(), start.moves)
      : start.startingFen;
  const color = params.color;
  const namedColor =
    typeof color === "string" && (SIDES as readonly string[]).includes(color)
      ? (color as Side)
      : undefined;
  return {
    start,
    unreadable: !decoded.ok,
    positionFen,
    setupPlies,
    positionColor:
      positionFen === undefined
        ? undefined
        : (namedColor ??
          (isBlackToMoveFromFen(positionFen) ? "black" : "white")),
  };
}
