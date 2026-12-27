import { useCallback, useMemo } from "react";
import {
  resolvePieceDisplay,
  type BlindfoldDisplaySettings,
} from "@blindfold-chess/features/board-display";
import {
  fenCharToPiece,
  fenToBoardFlat,
  squareToBoardIndex,
} from "@blindfold-chess/features/chess-core/fen";
import type { Square } from "@blindfold-chess/types";

import { PieceGlyph } from "./PieceGlyph";

/**
 * `StaticBoard`'s `renderSquare` for a position given as FEN: every piece
 * drawn on its square, whatever the blindfold preferences say. For picture
 * boards that show a position rather than ask about it (the practice
 * cards' worked examples, an exam's patterns).
 *
 * `display` draws the pieces as the blindfold settings of the game the
 * position is from had them instead (`playSettingsToThumbnailDisplay`).
 */
export function useFenSquares(
  fen: string,
  display: BlindfoldDisplaySettings | null = null,
): (square: Square, size: number) => React.ReactNode {
  const pieces = useMemo(() => fenToBoardFlat(fen), [fen]);
  return useCallback(
    (square: Square, size: number) => {
      const index = squareToBoardIndex(square);
      const char = index === null ? "" : pieces[index];
      const piece = char ? fenCharToPiece(char) : null;
      return piece ? (
        <PieceGlyph
          display={
            display
              ? resolvePieceDisplay(piece, display)
              : { kind: "piece", ...piece }
          }
          size={size}
        />
      ) : null;
    },
    [pieces, display],
  );
}
