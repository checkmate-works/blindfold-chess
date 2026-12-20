/**
 * The difficulty bands the practice modules fall into, easiest first.
 *
 * A band is what "related practice" means on a module's page: the other
 * modules in its band. (The practice list was narrowed by band until
 * 2026-12; it is narrowed by rank now, as the app's is.)
 *
 * Introduction comes last even though it is where a complete beginner starts.
 * It is not a harder band than Expert — it is not on the difficulty scale at
 * all. The three modules in it (algebraic notation, FEN, quadrant anchors)
 * teach how to read and name what the other bands then ask you to do, so they
 * are reference material rather than a step in the progression.
 */
export const PRACTICE_LEVELS = [
  'beginner',
  'intermediate',
  'advanced',
  'expert',
  'introduction',
] as const;

export type PracticeLevel = (typeof PRACTICE_LEVELS)[number];
