import type { LegalMovesPieceSelection } from "@blindfold-chess/features/legal-moves";
import type { PieceType } from "@blindfold-chess/types";

/** The web's four movement articles for legal moves, in its order. */
const ALL_ARTICLES = [
  "king-movement",
  "knight-movement",
  "rook-movement",
  "bishop-movement",
] as const;

type MovementArticle = (typeof ALL_ARTICLES)[number];

/**
 * The movement articles behind each piece choice. The queen has no article
 * of its own: it moves as a rook and a bishop together, so it takes both.
 * Random mixes every piece, so it keeps all four.
 */
const ARTICLES_FOR: Record<
  LegalMovesPieceSelection,
  readonly MovementArticle[]
> = {
  king: ["king-movement"],
  queen: ["rook-movement", "bishop-movement"],
  rook: ["rook-movement"],
  bishop: ["bishop-movement"],
  knight: ["knight-movement"],
  random: ALL_ARTICLES,
};

/**
 * The related articles the setup and the result list for the piece being
 * drilled: only the selected piece's movement, so the section stays a row
 * or two and the setup fits on one screen above its footer.
 */
export function relatedArticlesFor(
  selection: LegalMovesPieceSelection,
): readonly MovementArticle[] {
  return ARTICLES_FOR[selection];
}

/** The piece the web's card draws for each article. */
export const RELATED_ARTICLE_PIECES: Readonly<
  Record<MovementArticle, PieceType>
> = {
  "king-movement": "k",
  "knight-movement": "n",
  "rook-movement": "r",
  "bishop-movement": "b",
};
