import type { PieceType } from "@blindfold-chess/types";

/**
 * The piece an article's row draws in its icon, by learn article slug, where
 * the web's card for that article draws one of its own; every other article
 * takes its category's icon.
 *
 * The piece belongs to the article, not to the screen listing it: the knight
 * of `knight-movement` is the same on legal moves, route planner, knight
 * tour and a dojo rank's related articles. So it is one table here, read by
 * every article row, rather than a map each practice passes to the section
 * (three practices used to keep the same pairs apart, and a new screen
 * listing one of these articles would have drawn it without its piece).
 */
export const ARTICLE_PIECES: Readonly<Record<string, PieceType>> = {
  "king-movement": "k",
  "knight-movement": "n",
  "rook-movement": "r",
  "bishop-movement": "b",
  "knight-tour": "n",
};
