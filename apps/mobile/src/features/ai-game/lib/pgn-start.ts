import {
  type AiGameStart,
  deriveSideFromPgn,
  resolvePgnStart,
} from "@blindfold-chess/features/ai-game";
import {
  diagnoseChessJsPgnError,
  diagnosePgn,
  getFenAfterMoves,
  getStartingFen,
  isBlackToMoveFromFen,
  parsePgn,
  type PgnDiagnosis,
} from "@blindfold-chess/features/chess-core";
import type { Side } from "@blindfold-chess/types";

import { type AiGameStartParams, encodeStartParams } from "./start-params";

/**
 * How long the PGN screen waits after the last keystroke before it reads
 * the text, as the web's PGN box does: reading a long game is a full parse,
 * and a verdict that changes with every character reads as noise.
 */
export const PGN_CHECK_DELAY_MS = 1000;

/** What a pasted PGN makes of a game, as the PGN screen shows it. */
export type PgnStartCheck =
  /** Nothing typed: no verdict, no message. */
  | { readonly status: "empty" }
  | {
      readonly status: "readable";
      /** Where the game starts: the `[FEN]` position, and the mainline from it. */
      readonly start: AiGameStart;
      /** The side to move after the mainline, the side the game goes on with. */
      readonly sideToMove: Side;
    }
  | { readonly status: "unreadable"; readonly diagnosis: PgnDiagnosis };

/**
 * Reads a pasted PGN into the start it makes, through the shared
 * `resolvePgnStart` the web's PGN form uses, so both accept the same text.
 * The game starts after the whole mainline: there is no picking a move
 * part-way through (the web has none either); a player who wants an earlier
 * position cuts the PGN there.
 *
 * Text that does not read is explained by the shared `diagnosePgn`, which
 * names the move that cannot be played and where; where it finds nothing
 * wrong (its parser and chess.js disagree in a few corners), chess.js's own
 * error is asked, as on the web. A PGN with neither a move nor a `[FEN]`
 * position reads as "no moves": it would only be the standard game, which
 * the play tab starts in one tap.
 */
export function checkPgnStart(pgn: string): PgnStartCheck {
  if (!pgn.trim()) return { status: "empty" };
  const resolved = resolvePgnStart(pgn);
  if (!resolved.ok) {
    return { status: "unreadable", diagnosis: diagnoseRejectedPgn(pgn) };
  }
  const start = resolved.value;
  if (start.moves.length === 0 && !start.startingFen) {
    return { status: "unreadable", diagnosis: { code: "noMoves" } };
  }
  const position = getFenAfterMoves(
    start.startingFen ?? getStartingFen(),
    start.moves,
  );
  return {
    status: "readable",
    start,
    sideToMove: isBlackToMoveFromFen(position) ? "black" : "white",
  };
}

function diagnoseRejectedPgn(pgn: string): PgnDiagnosis {
  const located = diagnosePgn(pgn);
  if (located) return located;
  const loaded = parsePgn(pgn);
  if (loaded.ok) return { code: "unreadable" };
  const { cause } = loaded.error;
  return diagnoseChessJsPgnError(
    cause instanceof Error ? cause.message : String(cause),
  );
}

/** A message key with the values it is filled with. */
export type PgnMessage = {
  readonly key: string;
  readonly values?: Readonly<Record<string, string | number>>;
};

/**
 * The sentence for a PGN that does not read, one per kind of diagnosis, as
 * the web's `pgnDiagnosis` messages have them, except that the app's
 * sentence for a move that cannot be played leaves the ply out. The web
 * says "move 3, ply 5"; "ply" is a programmer's word for a half-move, the
 * move's own name and its move number already find it in the text, and the
 * app's other strings never use the word. The move number goes in as a
 * string: it is notation, and a number would be written with the
 * language's digit grouping ("1,024").
 */
export function pgnDiagnosisMessage(diagnosis: PgnDiagnosis): PgnMessage {
  switch (diagnosis.code) {
    case "illegalMove":
      return {
        key: "aiGame.starts.pgn.diagnosis.illegalMove",
        values: {
          san: diagnosis.san,
          moveNumber: String(diagnosis.moveNumber),
        },
      };
    case "illegalMoveUnlocated":
      return {
        key: "aiGame.starts.pgn.diagnosis.illegalMoveUnlocated",
        values: { san: diagnosis.san },
      };
    case "noMoves":
      return { key: "aiGame.starts.pgn.diagnosis.noMoves" };
    case "unreadable":
      return { key: "aiGame.starts.pgn.diagnosis.unreadable" };
  }
}

/**
 * The line under a PGN that reads: how many half-moves it plays and which
 * side is to move after them. A PGN of only a `[FEN]` position plays none,
 * and says it starts from that position instead of counting zero.
 */
export function pgnSummaryMessage(
  check: Extract<PgnStartCheck, { status: "readable" }>,
): PgnMessage {
  const count = check.start.moves.length;
  return count > 0
    ? // aiGame.starts.pgn.summary.white, aiGame.starts.pgn.summary.black (with _one / _other)
      {
        key: `aiGame.starts.pgn.summary.${check.sideToMove}`,
        values: { count },
      }
    : // aiGame.starts.pgn.positionOnly.white, aiGame.starts.pgn.positionOnly.black
      { key: `aiGame.starts.pgn.positionOnly.${check.sideToMove}` };
}

/** The setup screen's params for a PGN's game. */
export type PgnSetupParams = AiGameStartParams & { color?: Side };

/**
 * The setup screen's params for a PGN that reads: its start, and the colour
 * the player begins with, `deriveSideFromPgn` as on the web (the side to
 * move after the last move, so the player answers the game). When that
 * names no side, `color` is left out and the setup screen takes the side to
 * move in the position, which is the same side.
 */
export function pgnSetupParams(
  pgn: string,
  check: Extract<PgnStartCheck, { status: "readable" }>,
): PgnSetupParams {
  const color = deriveSideFromPgn(pgn);
  return {
    ...encodeStartParams(check.start),
    ...(color ? { color } : {}),
  };
}
