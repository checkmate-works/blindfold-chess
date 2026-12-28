import { useCallback, useMemo, useReducer } from "react";
import {
  type AiGameStart,
  type FenStartErrorKey,
  resolveFenStart,
} from "@blindfold-chess/features/ai-game";
import {
  validateFenFormat,
  EMPTY_PLACEMENT,
} from "@blindfold-chess/features/chess-core/fen";
import {
  type CastlingRights,
  NO_CASTLING_RIGHTS,
  buildFenFromParts,
  clampFenParts,
  enPassantRank,
  getCastlingAvailability,
  getEnPassantAvailability,
  parseCastlingField,
  parseFenFields,
} from "@blindfold-chess/features/chess-core/fen-fields";
import type { Result } from "@blindfold-chess/features/utils";
import { FILES, type PieceColor } from "@blindfold-chess/types";

/** One of the four castling rights, keyed as a FEN spells it. */
export type CastlingRight = keyof CastlingRights;

/** The parts of a FEN the position screen lets the player set. */
type PositionParts = {
  /** The piece-placement field only. */
  readonly placement: string;
  readonly sideToMove: PieceColor;
  readonly castling: CastlingRights;
  /** An en-passant target square (`e3`, `d6`) or `-`. */
  readonly enPassant: string;
};

type Action =
  | { type: "board"; placement: string }
  | { type: "sideToMove"; sideToMove: PieceColor }
  | { type: "castling"; right: CastlingRight; on: boolean }
  | { type: "enPassant"; square: string }
  | { type: "replace"; parts: PositionParts };

const INITIAL_PARTS: PositionParts = {
  placement: EMPTY_PLACEMENT,
  sideToMove: "w",
  castling: NO_CASTLING_RIGHTS,
  enPassant: "-",
};

/**
 * Drops the castling rights and the en-passant target that the placement
 * and the side to move no longer support. Every change goes through here,
 * so a right that fell away stays off: moving the rook back does not bring
 * it back, the player turns it on again.
 */
function clamped(parts: PositionParts): PositionParts {
  const { castling, enPassant } = clampFenParts(
    parts.placement,
    parts.sideToMove,
    parts.castling,
    parts.enPassant,
  );
  return { ...parts, castling, enPassant };
}

function reducer(parts: PositionParts, action: Action): PositionParts {
  switch (action.type) {
    case "board":
      return clamped({ ...parts, placement: action.placement });
    case "sideToMove":
      // A target square is left by the double step the side that just moved
      // made, so it never outlives a change of whose move it is.
      if (action.sideToMove === parts.sideToMove) return parts;
      return clamped({
        ...parts,
        sideToMove: action.sideToMove,
        enPassant: "-",
      });
    case "castling":
      return clamped({
        ...parts,
        castling: { ...parts.castling, [action.right]: action.on },
      });
    case "enPassant":
      return clamped({ ...parts, enPassant: action.square });
    case "replace":
      return clamped(action.parts);
  }
}

/**
 * Reads a FEN the player pasted into the parts the screen holds. Only the
 * placement has to be there and well formed (eight ranks of eight squares);
 * a missing or unreadable side to move keeps `current`'s, missing castling
 * means none and a missing target means none. Rights the placement cannot
 * support are dropped afterwards by `clamped`, as the shared
 * `resolveFenStart` drops them, rather than refusing the whole FEN.
 *
 * @returns `null` when the text has no placement or a malformed one.
 */
function partsFromFen(
  text: string,
  current: PositionParts,
): PositionParts | null {
  const fields = parseFenFields(text);
  if (!fields) return null;
  // `validateFenFormat` checks the placement with the board rule the other
  // FEN validators share, and wants a side to move after it; any side does,
  // since only the board is being asked about here.
  if (!validateFenFormat(`${fields.placement} w`)) return null;
  return {
    placement: fields.placement,
    sideToMove: fields.sideToMove ?? current.sideToMove,
    castling: fields.castling
      ? parseCastlingField(fields.castling)
      : NO_CASTLING_RIGHTS,
    enPassant: fields.enPassant ?? "-",
  };
}

/** What the screen starts from: `fen` when it can be read, else no pieces. */
function initialParts(fen: string | undefined): PositionParts {
  const parts = fen === undefined ? null : partsFromFen(fen, INITIAL_PARTS);
  return parts ? clamped(parts) : INITIAL_PARTS;
}

/**
 * The state of the "from a position" screen: the board's placement, the side
 * to move, the castling rights and the en-passant target, kept as separate
 * parts because each has a control of its own, and the start they make.
 *
 * @description
 * This hook is the only owner of the parts. The board editor is handed
 * `fen` and gives back a FEN of which only the placement is read
 * (`setBoard`), so the editor never holds a side to move or rights of its
 * own that could disagree with the controls.
 *
 * The parts are kept consistent by the rules the web's position form
 * applies, with the same shared functions:
 *
 * 1. Changing the side to move clears the en-passant target: the target
 *    belongs to the double step the other side just made.
 * 2. A target the pawns on the board no longer support is cleared, and
 *    stays cleared when the board supports it again.
 * 3. A castling right whose king or rook has left its square is turned off,
 *    and stays off when the piece comes back.
 *
 * The web applies them while rendering, because its side to move follows
 * the player's colour, a prop it does not own. Here every part changes
 * through this hook, so the rules are applied inside each change
 * (`clampFenParts`), and `fen` never shows a right or target about to be
 * dropped. A pasted FEN (`applyFen`) replaces all four parts at once, so a
 * target it names survives although its side to move differs from the one
 * shown before: rule 1 is about the player changing the side, not a paste.
 *
 * `resolution` is the shared `resolveFenStart` on `fen`, the check the web
 * form applies, so the two refuse the same positions for the same reasons.
 * Its `positionCheckCorrected` is the position whose side NOT to move is in
 * check: it is legal only with the other side to move, which is
 * `correctedSideToMove`. The web flips the player's colour for it; here the
 * screen asks the player to change the side to move.
 *
 * `initialFen` is the position to start from, read as a pasted FEN is, for a
 * screen that comes back to one set up before (a puzzle's draft). Like
 * `useState`'s, only the first render's counts: following it afterwards would
 * make a second owner of the parts, and a parent that keeps a copy of `fen`
 * would write its last one over the player's next change. A screen whose
 * position is replaced from outside calls `applyFen`. Text that cannot be
 * read starts the empty board, as leaving it out does.
 */
export function usePositionStart({
  initialFen,
}: { readonly initialFen?: string } = {}) {
  const [parts, dispatch] = useReducer(reducer, initialFen, initialParts);
  const { placement, sideToMove, castling, enPassant } = parts;

  const fen = useMemo(
    () => buildFenFromParts(placement, sideToMove, castling, enPassant),
    [placement, sideToMove, castling, enPassant],
  );

  const castlingAvailability = useMemo(
    () => getCastlingAvailability(placement),
    [placement],
  );

  /** The target squares the pawns on the board allow, `a` to `h`. */
  const enPassantSquares = useMemo(() => {
    const available = getEnPassantAvailability(placement, sideToMove);
    const rank = enPassantRank(sideToMove);
    return FILES.filter((file) => available[file]).map(
      (file) => `${file}${rank}`,
    );
  }, [placement, sideToMove]);

  const resolution = useMemo(
    (): Result<AiGameStart, FenStartErrorKey> =>
      resolveFenStart(fen, sideToMove),
    [fen, sideToMove],
  );

  const correctedSideToMove: PieceColor | null =
    !resolution.ok && resolution.error === "positionCheckCorrected"
      ? sideToMove === "w"
        ? "b"
        : "w"
      : null;

  /** Takes the placement from a FEN the board editor produced. */
  const setBoard = useCallback((boardFen: string) => {
    dispatch({ type: "board", placement: boardFen.split(" ")[0] });
  }, []);

  const setSideToMove = useCallback((side: PieceColor) => {
    dispatch({ type: "sideToMove", sideToMove: side });
  }, []);

  /** Turning on a right the placement does not support does nothing. */
  const setCastlingRight = useCallback((right: CastlingRight, on: boolean) => {
    dispatch({ type: "castling", right, on });
  }, []);

  /** `-` for none; a square not in `enPassantSquares` is ignored. */
  const setEnPassant = useCallback((square: string) => {
    dispatch({ type: "enPassant", square });
  }, []);

  /**
   * Replaces every part with a pasted FEN's.
   *
   * @returns what `fen` becomes, which is not always the text (a right the
   *   placement cannot support is dropped, the move counters are not kept),
   *   or `null`, changing nothing, when the text is not a FEN whose
   *   placement can be read.
   */
  const applyFen = useCallback(
    (text: string): string | null => {
      const read = partsFromFen(text, parts);
      if (!read) return null;
      const next = clamped(read);
      dispatch({ type: "replace", parts: next });
      return buildFenFromParts(
        next.placement,
        next.sideToMove,
        next.castling,
        next.enPassant,
      );
    },
    [parts],
  );

  return {
    placement,
    sideToMove,
    castling,
    enPassant,
    fen,
    castlingAvailability,
    enPassantSquares,
    resolution,
    correctedSideToMove,
    setBoard,
    setSideToMove,
    setCastlingRight,
    setEnPassant,
    applyFen,
  };
}

/** What {@link usePositionStart} returns, for the parts that draw it. */
export type PositionStart = ReturnType<typeof usePositionStart>;
