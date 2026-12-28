import type { SkillLevel } from "./types";

export const DEFAULT_TIME_LIMIT = 1000;

/**
 * The centipawns that stand in for a mate, above any evaluation, so that a
 * reader of the score alone still orders a mate above everything else. The
 * engine writes it and the game review reads a score at this value back as a
 * mate, so both take it from here.
 */
export const MATE_SCORE = 10000;

/**
 * The range Stockfish accepts for `UCI_Elo`, as the bundled Stockfish 17.1
 * reports it in its `uci` reply (`min 1320 max 3190`).
 *
 * Stockfish drops a `setoption` whose value falls outside a spin option's
 * range without a word, so a level mapped below 1320 does not play weaker:
 * the option keeps its default of 1320, and every such level plays alike.
 * The mapping below therefore stays inside this range.
 *
 * The rating is Stockfish's own scale, calibrated against engine games and
 * anchored to the CCRL 40/4 engine rating list — not FIDE, Chess.com or
 * Lichess ratings of human players.
 */
export const STOCKFISH_MIN_ELO = 1320;
export const STOCKFISH_MAX_ELO = 3190;

const ELO_STEP_PER_LEVEL = 100;

/** The top level, played at full strength rather than at a rating. */
const FULL_STRENGTH_LEVEL = 20;

/**
 * The rating Stockfish plays at for a skill level: 1320 at level 1, 100 more
 * per level up to 3120 at level 19. Level 20 is full strength, which no
 * `UCI_Elo` describes; it reports the top of the range, the most the scale
 * can say about it ({@link formatSkillLevelElo} shows it as "3190+").
 */
export function getEloForSkillLevel(level: SkillLevel): number {
  if (!isLimitedStrength(level)) return STOCKFISH_MAX_ELO;
  return STOCKFISH_MIN_ELO + (level - 1) * ELO_STEP_PER_LEVEL;
}

/** Whether a level caps Stockfish's strength with `UCI_Elo`. */
export function isLimitedStrength(level: SkillLevel): boolean {
  return level < FULL_STRENGTH_LEVEL;
}

/**
 * The rating as a level's label shows it: the number for a capped level,
 * and the top of the range with a "+" for full strength, which plays
 * stronger than any rating Stockfish can be capped at.
 */
export function formatSkillLevelElo(level: SkillLevel): string {
  const elo = getEloForSkillLevel(level);
  return isLimitedStrength(level) ? String(elo) : `${elo}+`;
}
