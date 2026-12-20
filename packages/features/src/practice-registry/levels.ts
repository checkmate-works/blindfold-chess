import type { PracticeMenuType } from "./registry";

/**
 * The difficulty bands the practice modules fall into, easiest first.
 *
 * @description
 * Both apps' practice cards carry their module's band as a small label
 * above the title (dots and a name), and on the web a band is also what
 * "related practice" means on a module's page. The practice lists are
 * narrowed by rank, not by band: the two filters together left most
 * combinations empty for thirteen modules, and the ranks already run from
 * easy to hard. The label is what the band adds — above all for the
 * modules no rank asks for, which are listed only under "All".
 *
 * Introduction comes last even though it is where a complete beginner
 * starts. It is not a harder band than Expert — it is not on the difficulty
 * scale at all. The three modules in it (algebraic notation, FEN, quadrant
 * anchors) teach how to read and name what the other bands then ask you to
 * do, so they are reference material rather than a step in the progression;
 * see {@link DIFFICULTY_RUNGS}. Merging Introduction into Beginner and
 * Expert into Advanced was tried (2026-09) and lost both distinctions.
 */
export const PRACTICE_LEVELS = [
  "beginner",
  "intermediate",
  "advanced",
  "expert",
  "introduction",
] as const;

export type PracticeLevel = (typeof PRACTICE_LEVELS)[number];

/**
 * The bands that ARE steps on the difficulty scale, easiest first.
 *
 * A card draws a band as its position here — one dot lit for Beginner, all
 * four for Expert — and Introduction, which is not on the scale, as the four
 * dots with none lit: where you are before the first level.
 */
export const DIFFICULTY_RUNGS = [
  "beginner",
  "intermediate",
  "advanced",
  "expert",
] as const satisfies readonly PracticeLevel[];

/** A band's step on the difficulty scale (0 for Beginner), or -1 off it. */
export function difficultyRung(level: PracticeLevel): number {
  return (DIFFICULTY_RUNGS as readonly PracticeLevel[]).indexOf(level);
}

/** The band of every module; a module missing here fails to compile. */
const PRACTICE_LEVEL_OF: Record<PracticeMenuType, PracticeLevel> = {
  square_colors: "beginner",
  coordinate_quiz: "beginner",
  legal_moves: "beginner",
  diagonal_quiz: "intermediate",
  board_symmetry: "intermediate",
  route_planner: "intermediate",
  position_memory: "advanced",
  puzzle: "advanced",
  knight_tour: "expert",
  recall: "expert",
  algebraic_notation: "introduction",
  fen: "introduction",
  quadrant_anchors: "introduction",
};

/** The difficulty band `menuType` is in. */
export function practiceLevel(menuType: PracticeMenuType): PracticeLevel {
  return PRACTICE_LEVEL_OF[menuType];
}
