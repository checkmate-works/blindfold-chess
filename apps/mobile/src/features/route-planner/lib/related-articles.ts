import type { RoutePlannerChallengePiece } from "@blindfold-chess/features/route-planner";

/** The learn articles on the two challenge pieces' movement. */
export const RELATED_ARTICLES = ["knight-movement", "bishop-movement"] as const;

/**
 * The one article the setup and the result show: the movement of the piece
 * being routed. The setup keeps the section to a single row so it fits on
 * one screen above its footer, and the result follows it, so a knight run
 * is not pointed at the bishop's article (the web's result lists both).
 */
export const RELATED_ARTICLES_FOR: Record<
  RoutePlannerChallengePiece,
  (typeof RELATED_ARTICLES)[number]
> = {
  knight: "knight-movement",
  bishop: "bishop-movement",
};

/** The piece the web's card draws for each article. */
export const RELATED_ARTICLE_PIECES = {
  "knight-movement": "n",
  "bishop-movement": "b",
} as const;
