/**
 * What the game setup says about the game ranks (1kyu, 1dan): which one a
 * won game is aimed at, each of its conditions checked against the settings
 * being chosen, and the smallest change of settings that meets them.
 *
 * @description
 * The requirement itself is shown everywhere as one short line ("Win with
 * the board hidden"), since it is also a button's label. What a qualifying
 * game needs beyond that line is said on the screen where the game is set
 * up, in both apps, and judged here with the same predicates the server
 * grades a won game with ({@link gameWinMeets}), so the setup cannot call
 * settings qualifying that the server would refuse.
 */
import {
  EARNED_RANK_SLUGS,
  RANK_REQUIREMENTS,
  rankStanding,
  type EarnedRankSlug,
  type RankSlug,
} from "../dojo-ranks/ranks";
import { isConstrainedPlaySettings } from "../game-record/play-settings-constraint";
import { startedFromStandardPosition } from "../game-record/standard-start";
import type { GamePlaySettings } from "../game-record/types";
import { isGameWinRequirement, type GameWinRequirement } from "./game-win";

/** A rank whose requirement is a won game, with that requirement. */
export type GameRankGoal = {
  readonly rank: EarnedRankSlug;
  readonly requirement: GameWinRequirement;
};

/**
 * Every rank that asks for a won game, the lower first, read off the ranks'
 * requirements: what both apps list under the player's own games.
 */
export const GAME_RANK_GOALS: readonly GameRankGoal[] =
  EARNED_RANK_SLUGS.flatMap((rank) => {
    const requirement = RANK_REQUIREMENTS[rank].find(isGameWinRequirement);
    return requirement ? [{ rank, requirement }] : [];
  });

/**
 * The game rank a game setup points the player at: the lowest rank asking
 * for a won game (1kyu, then 1dan) that the player does not hold.
 * Undefined once both are held.
 *
 * Not only the very next rank: a won game is graded for every game
 * requirement whatever the player holds, so a 3kyu player's constrained win
 * already counts towards 1kyu, and saying so where games are set up costs
 * nothing.
 */
export function gameRankGoal(
  highest: RankSlug | undefined,
): GameRankGoal | undefined {
  return GAME_RANK_GOALS.find(
    ({ rank }) => rankStanding(rank, highest) !== "achieved",
  );
}

/**
 * How the game being set up starts: a position other than the standard one
 * (`startingFen`), or moves pre-played at setup from an opening or a PGN
 * (`setupPlies`). Absent or null for the standard start.
 */
export type GameStart = {
  readonly startingFen?: string | null;
  readonly setupPlies?: number | null;
};

/**
 * One condition of a game requirement, as a setup lists it.
 *
 * - `constrained`: 1kyu's one condition, some setting hides something.
 * - `standardStart`: 1dan's game starts from the standard position with no
 *   moves pre-played.
 * - `boardHidden`: 1dan's board is not "Always visible" (and must stay so
 *   all game, which the setup cannot check).
 * - `peeks`: 1dan's peek allowance, counted during the game.
 *
 * `met` is what the setup can tell before the game: true or false for the
 * settings chosen, undefined for what only the game itself decides.
 */
export type GoalCondition = {
  readonly key: "constrained" | "standardStart" | "boardHidden" | "peeks";
  readonly met: boolean | undefined;
};

/** The conditions of `requirement` against the game being set up. */
export function goalConditions(
  requirement: GameWinRequirement,
  settings: GamePlaySettings,
  start: GameStart = {},
): GoalCondition[] {
  if (requirement.type === "game_publish_win") {
    return [{ key: "constrained", met: isConstrainedPlaySettings(settings) }];
  }
  return [
    {
      key: "standardStart",
      met: startedFromStandardPosition(start.startingFen, start.setupPlies),
    },
    { key: "boardHidden", met: settings.boardVisibility !== "always" },
    { key: "peeks", met: undefined },
  ];
}

/**
 * Whether the settings chosen meet every condition the setup can decide:
 * none of them is false. What only the game decides (1dan's peeks) does not
 * count against it, so a setup that does all it can reads as met, and a
 * win with it counts as long as the game keeps to the rest.
 */
export function goalSettingsMet(
  requirement: GameWinRequirement,
  settings: GamePlaySettings,
  start: GameStart = {},
): boolean {
  return goalConditions(requirement, settings, start).every(
    ({ met }) => met !== false,
  );
}

/**
 * The smallest change of settings that meets the conditions the setup
 * decides, or undefined when they are met already or no setting can meet
 * them (a game from a set-up position, an opening or a PGN never counts for
 * 1dan).
 *
 * - 1kyu: Piece Color "All White". Any constraint counts, and this one
 *   keeps the board in view, so a player who wants to see the board still
 *   can; most players are already constrained by the default
 *   "Peek on demand" and see no fix at all.
 * - 1dan: board "Peek on demand", the default and the gentlest setting that
 *   is not "Always visible".
 */
export function goalFix(
  requirement: GameWinRequirement,
  settings: GamePlaySettings,
  start: GameStart = {},
): Partial<GamePlaySettings> | undefined {
  const conditions = goalConditions(requirement, settings, start);
  if (conditions.some(({ key, met }) => key === "standardStart" && !met)) {
    return undefined;
  }
  if (goalSettingsMet(requirement, settings, start)) return undefined;
  return requirement.type === "game_publish_win"
    ? { pieceColors: "white-only" }
    : { boardVisibility: "peek" };
}
