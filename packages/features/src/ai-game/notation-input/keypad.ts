import type { DisplayPieceType } from "../../common/piece-glyphs";
import type { CastlingToken, NotationChar } from "./types";

/**
 * The SAN keypad's fixed buttons, in the order web and mobile draw them.
 * `labelKey` is the last segment of the button's accessible-name key
 * (`buttonInput.piece.*`, `buttonInput.symbol.*`, `buttonInput.castling.*`);
 * each app resolves it with its own translator.
 */

export type KeypadPieceLabelKey =
  "king" | "queen" | "rook" | "bishop" | "knight";

export const PIECE_BUTTONS: ReadonlyArray<{
  char: NotationChar;
  type: DisplayPieceType;
  labelKey: KeypadPieceLabelKey;
}> = [
  { char: "K", type: "k", labelKey: "king" },
  { char: "Q", type: "q", labelKey: "queen" },
  { char: "R", type: "r", labelKey: "rook" },
  { char: "B", type: "b", labelKey: "bishop" },
  { char: "N", type: "n", labelKey: "knight" },
];

export const ANNOTATION_BUTTONS: ReadonlyArray<{
  char: NotationChar;
  labelKey: "check" | "promotion" | "checkmate";
}> = [
  { char: "+", labelKey: "check" },
  { char: "=", labelKey: "promotion" },
  { char: "#", labelKey: "checkmate" },
];

export const CASTLING_BUTTONS: ReadonlyArray<{
  move: CastlingToken;
  labelKey: "kingside" | "queenside";
}> = [
  { move: "O-O", labelKey: "kingside" },
  { move: "O-O-O", labelKey: "queenside" },
];
