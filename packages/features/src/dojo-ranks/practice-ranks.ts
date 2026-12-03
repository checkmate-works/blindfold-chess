import {
  EARNED_RANK_SLUGS,
  MUKYU_SLUG,
  RANK_REQUIREMENTS,
  type RankRequirement,
  type RankSlug,
} from "./ranks";

/**
 * The introductory practices, which belong to mukyu (無級).
 *
 * Mukyu has no requirements, so it can never be derived from
 * {@link RANK_REQUIREMENTS}. Reading algebraic notation and finding the
 * quadrant anchors are what "being ready to start training" means, so these
 * two practices are attached to mukyu explicitly. They are the only practices
 * whose rank is written down instead of derived.
 *
 * The order is the order a beginner meets them in (notation first), and it is
 * the order {@link practiceMenuTypesForRank} lists them for mukyu.
 */
const MUKYU_MENU_TYPES: readonly string[] = [
  "algebraic_notation",
  "quadrant_anchors",
];

/**
 * The practice a requirement asks for work in, or `undefined` when it asks
 * for none.
 *
 * A `challenge_score` requirement names its practice directly. An
 * `exam_problem` requirement names the kind of problem instead, and each kind
 * is set by the practice of the same name (`position_memory`, `puzzle`), so
 * the problem kind is read as the menu type as-is. The game requirements
 * (1kyu, 1dan) are played outside any practice.
 *
 * {@link rankForPracticeMenuType} and {@link practiceMenuTypesForRank} both
 * read this one mapping, in opposite directions, so the rank a practice
 * belongs to and the practices a rank lists cannot disagree.
 */
function practiceOfRequirement(
  requirement: RankRequirement,
): string | undefined {
  switch (requirement.type) {
    case "challenge_score":
      return requirement.menuType;
    case "exam_problem":
      return requirement.problem;
    case "game_publish_win":
    case "game_publish_win_hidden_board":
      return undefined;
    default: {
      // A new requirement type has to say here whether it names a practice.
      // Falling through to `undefined` would drop that practice from its
      // rank's list and from the rank badges without any error.
      const _exhaustive: never = requirement;
      return _exhaustive;
    }
  }
}

/**
 * The rank a practice belongs to: the lowest rank whose requirements ask for
 * it, `mukyu` for the introductory practices, or `undefined` when no rank asks
 * for it.
 *
 * @description
 * This is the single place that decides which rank a practice is "for". The
 * web's practice list badges and the app's rank filter both read it, so the
 * two cannot disagree, and neither keeps its own table.
 *
 * The answer is derived from {@link RANK_REQUIREMENTS} rather than listed, so
 * changing a rank's requirements moves the practice to its new rank
 * everywhere at once. Earned ranks are scanned lowest first, and the first
 * one with a requirement naming the practice wins — a practice asked for by
 * several ranks belongs to the lowest of them, where the user first meets it.
 * Only the introductory practices (algebraic notation, quadrant anchors) are
 * mapped by hand, to mukyu, because mukyu has no requirements to derive from.
 *
 * With the current requirements: coordinate quiz and square colours are
 * 5kyu, legal moves 4kyu, route planner 3kyu, and position memory and puzzle
 * 2kyu (through the 2kyu exam problems).
 *
 * @param menuType The practice's `menuType` in snake_case (`square_colors`,
 *   `legal_moves`, …), as used by challenge leaderboards.
 */
export function rankForPracticeMenuType(
  menuType: string,
): RankSlug | undefined {
  if (MUKYU_MENU_TYPES.includes(menuType)) return MUKYU_SLUG;
  return EARNED_RANK_SLUGS.find((slug) =>
    RANK_REQUIREMENTS[slug].some(
      (requirement) => practiceOfRequirement(requirement) === menuType,
    ),
  );
}

/**
 * The practices a rank's requirements ask for, in requirement order, each
 * once.
 *
 * @description
 * This is {@link rankForPracticeMenuType} read the other way round, from the
 * same mapping: mukyu lists its introductory practices, an earned rank lists
 * the practice of each `challenge_score` requirement (its `menuType`) and of
 * each `exam_problem` requirement (the problem kind read as the practice of
 * the same name — 2kyu gives `position_memory` and `puzzle`). Game
 * requirements have no practice, so 1kyu and 1dan list nothing.
 *
 * A practice named by several requirements of one rank (4kyu asks for three
 * `legal_moves` leaderboards) is listed once, at its first requirement.
 *
 * With the current requirements every practice returned belongs to the rank
 * it was asked for, because no practice is asked for by two ranks.
 *
 * @returns Menu types in snake_case (`square_colors`, `legal_moves`, …).
 */
export function practiceMenuTypesForRank(rank: RankSlug): readonly string[] {
  if (rank === MUKYU_SLUG) return MUKYU_MENU_TYPES;
  const menuTypes: string[] = [];
  for (const requirement of RANK_REQUIREMENTS[rank]) {
    const menuType = practiceOfRequirement(requirement);
    if (menuType !== undefined && !menuTypes.includes(menuType)) {
      menuTypes.push(menuType);
    }
  }
  return menuTypes;
}
