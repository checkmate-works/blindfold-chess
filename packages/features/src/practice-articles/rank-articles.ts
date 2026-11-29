/**
 * The learn articles of each rank, derived from the practices its
 * requirements ask for and the articles those practices link to.
 *
 * Two functions answer two different questions, so they treat an article
 * shared by several ranks differently:
 *
 * - {@link articlesForRank} — "what does this rank need me to read?" — keeps
 *   every article of the rank, even one an earlier rank already lists. A
 *   rank's detail screen reads it.
 * - {@link learnTableOfContents} — "where in the learn tab does each article
 *   go?" — places every article exactly once.
 *
 * One deduplicated list could not serve both: 3kyu's route planner links the
 * knight and bishop articles, which 4kyu's legal moves already lists, so 3kyu's
 * detail screen would show nothing.
 */
import { practiceMenuTypesForRank } from "../dojo-ranks/practice-ranks";
import { RANK_SLUGS, type RankSlug } from "../dojo-ranks/ranks";
import { practiceArticles } from "./articles";

/**
 * Every article of the practices a rank's requirements ask for: in
 * requirement order, then in each practice's table order, each article once.
 *
 * @description
 * A practice contributes all of its articles, not the ones matching the
 * leaderboards the rank asks for. 4kyu asks for the king, knight and bishop
 * boards of legal moves; narrowing by them would drop `rook-movement`, and it
 * would end up among the side columns as if it were a detour. The 4kyu
 * practice is legal moves as a whole, and the rook is one of its subjects.
 *
 * Articles an earlier rank already lists are kept (3kyu lists the knight and
 * bishop articles that 4kyu does too), because this answers what the rank
 * needs, not where an article is filed. Ranks earned by playing games (1kyu,
 * 1dan) have no practice, so they have no articles.
 */
export function articlesForRank(rank: RankSlug): readonly string[] {
  const slugs: string[] = [];
  for (const menuType of practiceMenuTypesForRank(rank)) {
    for (const slug of practiceArticles(menuType)?.slugs ?? []) {
      if (!slugs.includes(slug)) slugs.push(slug);
    }
  }
  return slugs;
}

/**
 * Splits the learn articles into a section per rank and the side columns.
 *
 * @description
 * Each article goes under the first rank, lowest first, whose
 * {@link articlesForRank} lists it — where the user first needs it — and only
 * there, so the table of contents is a partition: every article appears once,
 * and reading through the sections reads everything once. Within a rank the
 * order is {@link articlesForRank}'s. A rank whose articles all appeared
 * earlier gets an empty section (3kyu today).
 *
 * Articles no rank lists become `columns`, in the order of `allSlugs`.
 * Slugs a rank lists but `allSlugs` lacks (an article not published on this
 * platform) are dropped, so the result never links to a missing article.
 *
 * @param allSlugs Every article the platform publishes.
 */
export function learnTableOfContents(allSlugs: readonly string[]): {
  readonly byRank: Readonly<Record<RankSlug, readonly string[]>>;
  readonly columns: readonly string[];
} {
  const available = new Set(allSlugs);
  const placed = new Set<string>();
  const byRank = {} as Record<RankSlug, readonly string[]>;
  for (const rank of RANK_SLUGS) {
    const section = articlesForRank(rank).filter(
      (slug) => available.has(slug) && !placed.has(slug),
    );
    for (const slug of section) placed.add(slug);
    byRank[rank] = section;
  }
  const columns: string[] = [];
  for (const slug of allSlugs) {
    if (!placed.has(slug)) {
      placed.add(slug);
      columns.push(slug);
    }
  }
  return { byRank, columns };
}
