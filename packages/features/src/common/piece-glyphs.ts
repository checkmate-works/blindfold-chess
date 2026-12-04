import type { PieceType } from "@blindfold-chess/types";

/**
 * Every piece letter except the pawn's.
 */
export type DisplayPieceType = Extract<PieceType, "b" | "n" | "r" | "q" | "k">;
