/**
 * Which learn articles each practice links to.
 *
 * @description
 * One table, keyed by the practice's snake_case menu type, instead of a list
 * kept by each setup and result screen. A single table is what lets a rank be
 * mapped to its articles (see `rank-articles.ts`): a rank names practices,
 * and only this table knows what those practices read.
 *
 * It is a feature of its own rather than part of `dojo-ranks`, because an
 * article is an attribute of a practice, not of a rank. It is not a column of
 * the practice registry either, because the registry only holds what every
 * platform shares, and these lists differ between the web and the app.
 *
 * The table is the mobile app's lists as they are today. The web's practice
 * pages differ in places — the web's coordinate quiz also lists
 * `algebraic-notation`, its diagonal quiz lists articles the app does not,
 * and its route planner result lists both piece articles whatever piece was
 * played — and they are deliberately not merged here. Moving the app towards
 * the web's lists would add links its setup screens have no room for (each
 * must fit on one screen without scrolling). When the web adopts this table,
 * the differences are settled then.
 */
import type { PracticeMenuType } from "../practice-registry/registry";

/**
 * How a practice relates to its articles.
 *
 * - `prerequisite`: the article teaches what the practice assumes, so the
 *   setup screen heads the links "Required Knowledge".
 * - `related`: the article covers the same ground, so the setup screen heads
 *   them "Related Articles".
 *
 * Only the setup screen reads the kind. The result screen always heads the
 * links "Related Articles", whatever the kind, because the app has a single
 * heading for that place.
 */
export type PracticeArticleKind = "prerequisite" | "related";

/**
 * The articles one practice links to.
 *
 * Kept as plain data (no functions) so the table reads the same from any
 * platform that imports it.
 */
export type PracticeArticleEntry = {
  /**
   * Picks the setup screen's heading: "Required Knowledge" for
   * `prerequisite`, "Related Articles" for `related`. The result screen says
   * "Related Articles" for both.
   */
  readonly kind: PracticeArticleKind;
  /** Every article of the practice (article slugs), in display order. */
  readonly slugs: readonly string[];
  /**
   * Narrower lists for a practice whose setting picks the subject: the piece
   * selection of legal moves, the piece of the route planner. A variant not
   * listed here, and an omitted variant, get all of `slugs` — which is why
   * legal moves' `random` is absent: it drills every piece, so it gets every
   * article.
   */
  readonly byVariant?: Readonly<Record<string, readonly string[]>>;
};

const TABLE = {
  algebraic_notation: { kind: "prerequisite", slugs: ["algebraic-notation"] },
  quadrant_anchors: { kind: "related", slugs: ["anchor-squares"] },
  square_colors: { kind: "prerequisite", slugs: ["square-colors"] },
  coordinate_quiz: {
    kind: "related",
    slugs: ["coordinate-confusion", "anchor-squares"],
  },
  legal_moves: {
    kind: "related",
    slugs: [
      "king-movement",
      "knight-movement",
      "rook-movement",
      "bishop-movement",
    ],
    byVariant: {
      king: ["king-movement"],
      queen: ["rook-movement", "bishop-movement"],
      rook: ["rook-movement"],
      bishop: ["bishop-movement"],
      knight: ["knight-movement"],
    },
  },
  route_planner: {
    kind: "related",
    slugs: ["knight-movement", "bishop-movement"],
    byVariant: {
      knight: ["knight-movement"],
      bishop: ["bishop-movement"],
    },
  },
  diagonal_quiz: { kind: "related", slugs: ["diagonals"] },
  board_symmetry: { kind: "prerequisite", slugs: ["board-symmetry"] },
  position_memory: {
    kind: "prerequisite",
    slugs: ["position-memory", "de-groot-experiment"],
  },
  knight_tour: { kind: "related", slugs: ["knight-tour", "knight-movement"] },
  fen: { kind: "prerequisite", slugs: ["fen-notation"] },
} satisfies Partial<Record<PracticeMenuType, PracticeArticleEntry>>;

/**
 * The articles of each practice that links to any, keyed by the practice's
 * snake_case menu type. Practices without articles (`puzzle`, `recall`) have
 * no key. The keys are checked against the practice registry, so a renamed
 * or removed practice fails to compile here.
 */
export const PRACTICE_ARTICLES: Readonly<
  Partial<Record<PracticeMenuType, PracticeArticleEntry>>
> = TABLE;

const ENTRIES: Readonly<Partial<Record<string, PracticeArticleEntry>>> =
  PRACTICE_ARTICLES;

/**
 * The articles a practice links to under its current setting, or `undefined`
 * when the practice links to none.
 *
 * @param menuType The practice's snake_case menu type (`legal_moves`, …).
 * @param variant The setting that picks the subject (legal moves' piece
 *   selection, the route planner's piece). A variant the practice does not
 *   narrow by, or none, gives every article of the practice.
 */
export function practiceArticles(
  menuType: string,
  variant?: string,
):
  | { readonly kind: PracticeArticleKind; readonly slugs: readonly string[] }
  | undefined {
  const entry = ENTRIES[menuType];
  if (entry === undefined) return undefined;
  const narrowed =
    variant === undefined ? undefined : entry.byVariant?.[variant];
  return { kind: entry.kind, slugs: narrowed ?? entry.slugs };
}

/**
 * The practices that link to an article, in the table's order: the way
 * back from an article to where it is put to use. Every practice whose
 * list holds the article counts, whichever of its variants narrows to it.
 *
 * @param slug The article's slug.
 */
export function practicesForArticle(slug: string): PracticeMenuType[] {
  return (
    Object.entries(PRACTICE_ARTICLES) as [
      PracticeMenuType,
      PracticeArticleEntry,
    ][]
  )
    .filter(([, entry]) => entry.slugs.includes(slug))
    .map(([menuType]) => menuType);
}
