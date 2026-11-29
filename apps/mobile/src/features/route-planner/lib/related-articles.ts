import type { RoutePlannerChallengePiece } from "@blindfold-chess/features/route-planner";

/**
 * The learn articles on the two challenge pieces' movement, which the web
 * lists under its result page's "Related Learning". The result screen shows
 * both, as the web does.
 */
export const RELATED_ARTICLES = ["knight-movement", "bishop-movement"] as const;

/**
 * The one article the setup screen shows: the movement of the piece being
 * routed, so the section stays a single row and the setup fits on one
 * screen above its footer.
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
