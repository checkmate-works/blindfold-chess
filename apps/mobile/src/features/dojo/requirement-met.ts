import {
  EARNED_RANK_SLUGS,
  RANK_REQUIREMENTS,
  rankStanding,
  type EarnedRankSlug,
  type ExamProblemKind,
  type RankRequirement,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";

import { rankUpHeadline } from "./rank-up";

/**
 * A requirement a run met for the first time, and the rank it belongs to:
 * what `RequirementMetSheet` announces over a result that moved the player
 * towards a rank without granting it.
 */
export type RequirementMet = {
  readonly rank: EarnedRankSlug;
  readonly requirement: RankRequirement;
};

/**
 * The requirement a recorded challenge run met for the first time, or
 * undefined when it met none.
 *
 * @description
 * A `challenge_score` requirement is met once the best score on its
 * `(menuType, leaderboardKey)` reaches `minScore`, so the run meets one for
 * the first time exactly when its own score reaches the bar and the best
 * before it (the finish summary's `previousBestScore`, absent on a first
 * run) did not. A run that only repeats a score already over the bar says
 * nothing: announcing it on every run would wear the announcement out.
 *
 * Only ranks the player does not hold count (a held rank marks every one of
 * its requirements met already), and nothing is announced when the run
 * granted a rank: `RankUpSheet` speaks for that run, and one sheet over a
 * result is enough. Where one score clears requirements of several ranks
 * the lowest is named, being the one the player is working on.
 */
export function challengeRequirementMet({
  menuType,
  leaderboardKey,
  currentScore,
  previousBestScore,
  highest,
  granted,
}: {
  readonly menuType: string;
  readonly leaderboardKey: string | undefined;
  readonly currentScore: number | undefined;
  readonly previousBestScore: number | undefined;
  readonly highest: RankSlug | undefined;
  readonly granted: readonly string[];
}): RequirementMet | undefined {
  if (leaderboardKey === undefined || currentScore === undefined) {
    return undefined;
  }
  if (rankUpHeadline(granted) !== undefined) return undefined;
  for (const rank of EARNED_RANK_SLUGS) {
    if (rankStanding(rank, highest) === "achieved") continue;
    const requirement = RANK_REQUIREMENTS[rank].find(
      (r) =>
        r.type === "challenge_score" &&
        r.menuType === menuType &&
        r.leaderboardKey === leaderboardKey &&
        currentScore >= r.minScore &&
        (previousBestScore === undefined || previousBestScore < r.minScore),
    );
    if (requirement) return { rank, requirement };
  }
  return undefined;
}

/**
 * The exam problem a recorded pass met for the first time, or undefined.
 *
 * @description
 * An exam problem is met once the server has recorded a pass of it, so a
 * recorded pass meets it for the first time when the journey did not have
 * it before the answer was sent (`wasMet`). As with challenges, a pass that
 * granted the rank is left to `RankUpSheet`.
 */
export function examRequirementMet({
  exam,
  kind,
  passed,
  recorded,
  wasMet,
  granted,
}: {
  readonly exam: EarnedRankSlug;
  readonly kind: ExamProblemKind;
  readonly passed: boolean;
  readonly recorded: boolean;
  readonly wasMet: boolean;
  readonly granted: readonly string[];
}): RequirementMet | undefined {
  if (!passed || !recorded || wasMet) return undefined;
  if (rankUpHeadline(granted) !== undefined) return undefined;
  const requirement = RANK_REQUIREMENTS[exam].find(
    (r) => r.type === "exam_problem" && r.problem === kind,
  );
  return requirement ? { rank: exam, requirement } : undefined;
}
