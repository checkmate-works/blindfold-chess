import { Chess } from "chess.js";

import {
  buildFenFromParts,
  clampFenParts,
  parseCastlingField,
  parseFenFields,
} from "./fen-fields";
import { validateFenSemantic } from "./validate-fen-semantic";

/**
 * Why a recreated board is no position an engine can analyse, in the terms a
 * player can act on.
 *
 * - `kings`: not exactly one king of each colour.
 * - `pawn_placement`: a pawn on the first or last rank.
 * - `piece_count`: more than 8 pawns or 16 pieces on one side.
 * - `opponent_in_check`: the side not to move is in check, so the side to
 *   move could take the king.
 * - `illegal_position`: anything else that fails to load.
 */
export type UnanalyzableReason =
  | "kings"
  | "pawn_placement"
  | "piece_count"
  | "opponent_in_check"
  | "illegal_position";

export type AnalyzablePositionResult =
  | {
      ok: true;
      /** The FEN to hand to an analysis board: rights the board supports, clocks reset. */
      fen: string;
    }
  | { ok: false; reason: UnanalyzableReason };

/**
 * Whether the board a player rebuilt is a position worth analysing, and the
 * FEN to analyse it with.
 *
 * A recreation is judged by its pieces and side to move only. Its castling
 * rights and en-passant target are carried over from the original FEN rather
 * than set by the player, so a rook rebuilt one square off would otherwise
 * fail on castling rights the player never chose; those two fields are first
 * cut down to what the placement supports (`clampFenParts`). Clocks are reset,
 * as they are for any set-up position.
 *
 * On top of `validateFenSemantic`, the side not to move must not be in check:
 * chess.js loads such a position, but no game reaches it and an engine cannot
 * make sense of it.
 */
export function analyzablePosition(fen: string): AnalyzablePositionResult {
  const fields = parseFenFields(fen);
  if (!fields) return { ok: false, reason: "illegal_position" };

  const turn = fields.sideToMove ?? "w";
  const { castling, enPassant } = clampFenParts(
    fields.placement,
    turn,
    parseCastlingField(fields.castling ?? "-"),
    fields.enPassant ?? "-",
  );
  const rebuilt = buildFenFromParts(
    fields.placement,
    turn,
    castling,
    enPassant,
  );

  const semantic = validateFenSemantic(rebuilt);
  if (!semantic.ok) {
    const { reason } = semantic;
    return {
      ok: false,
      reason:
        reason === "kings" ||
        reason === "pawn_placement" ||
        reason === "piece_count"
          ? reason
          : "illegal_position",
    };
  }

  // Hand the move to the other side (no en-passant target, which belongs to
  // the side to move) and ask whether it is in check there.
  const otherSide = buildFenFromParts(
    fields.placement,
    turn === "w" ? "b" : "w",
    castling,
    "-",
  );
  try {
    if (new Chess(otherSide).inCheck()) {
      return { ok: false, reason: "opponent_in_check" };
    }
  } catch {
    return { ok: false, reason: "illegal_position" };
  }

  return { ok: true, fen: rebuilt };
}
