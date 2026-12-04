import {
  EARNED_RANK_SLUGS,
  RANK_REQUIREMENTS,
  rankStanding,
  type EarnedRankSlug,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";
import {
  isGameWinRequirement,
  type GameWinRequirement,
} from "@blindfold-chess/features/dojo-journey";
import {
  isConstrainedPlaySettings,
  startedFromStandardPosition,
} from "@blindfold-chess/features/game-record";
import type { PerGamePreferences } from "@blindfold-chess/features/game-preferences";

import { playSettingsOf } from "./rank-evidence";

/** A rank whose requirement is a won game, with that requirement. */
export type GameRankGoal = {
  readonly rank: EarnedRankSlug;
  readonly requirement: GameWinRequirement;
};

/**
 * The game rank the AI-game setup points the player at: the lowest rank
 * asking for a won game (1kyu, then 1dan) that the player does not hold.
 * Undefined once both are held.
 *
 * Not only the very next rank: a won game is graded for every game
 * requirement whatever the player holds, so a 3kyu player's constrained win
 * already counts towards 1kyu, and saying so on the screen where games are
 * set up costs nothing.
 */
export function gameRankGoal(
  highest: RankSlug | undefined,
): GameRankGoal | undefined {
  for (const rank of EARNED_RANK_SLUGS) {
    if (rankStanding(rank, highest) === "achieved") continue;
    const requirement = RANK_REQUIREMENTS[rank].find(isGameWinRequirement);
    if (requirement) return { rank, requirement };
  }
  return undefined;
}

/**
 * One condition of a game requirement, as the setup sheet lists it.
 *
 * - `constrained`: 1kyu's one condition, some setting hides something.
 * - `standardStart`: 1dan's game starts from the standard position.
 * - `boardHidden`: 1dan's blindfold is not "Always visible" (and must stay
 *   so all game, which the setup cannot check).
 * - `peeks`: 1dan's peek allowance, counted during the game.
 *
 * `met` is what the setup can tell before the game: true or false for the
 * settings chosen, undefined for what only the game itself decides.
 */
export type GoalCondition = {
  readonly key: "constrained" | "standardStart" | "boardHidden" | "peeks";
  readonly met: boolean | undefined;
};

/**
 * The conditions of `requirement` against the game being set up, with the
 * same shared predicates the server grades a won game with, so the sheet
 * cannot call settings qualifying that the server would refuse.
 */
export function goalConditions(
  requirement: GameWinRequirement,
  preferences: PerGamePreferences,
  startingFen: string | undefined,
): GoalCondition[] {
  if (requirement.type === "game_publish_win") {
    return [
      {
        key: "constrained",
        met: isConstrainedPlaySettings(playSettingsOf(preferences)),
      },
    ];
  }
  return [
    {
      key: "standardStart",
      met: startedFromStandardPosition(startingFen ?? null, null),
    },
    { key: "boardHidden", met: preferences.boardVisibility !== "always" },
    { key: "peeks", met: undefined },
  ];
}

/**
 * The smallest change of settings that meets the conditions the setup
 * decides, or undefined when they are met already or no setting can meet
 * them (a game from a guide's position never counts for 1dan).
 *
 * - 1kyu: Piece Color "All White". Any constraint counts, and this one
 *   keeps the board in view, so a player who wants to see the board still
 *   can; most players are already constrained by the default
 *   "Peek on demand" and see no fix at all.
 * - 1dan: Blindfold "Peek on demand", the default and the gentlest setting
 *   that is not "Always visible".
 */
export function goalFix(
  requirement: GameWinRequirement,
  preferences: PerGamePreferences,
  startingFen: string | undefined,
): Partial<PerGamePreferences> | undefined {
  const conditions = goalConditions(requirement, preferences, startingFen);
  if (conditions.some(({ key, met }) => key === "standardStart" && !met)) {
    return undefined;
  }
  if (conditions.every(({ met }) => met !== false)) return undefined;
  return requirement.type === "game_publish_win"
    ? { pieceColors: "white-only" }
    : { boardVisibility: "peek" };
}
