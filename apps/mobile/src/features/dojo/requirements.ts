import type { TFunction } from "i18next";
import {
  challengeNameKey,
  isRankSlug,
  type RankRequirement,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";
import { isGameWinRequirement } from "@blindfold-chess/features/dojo-journey";
import { MODULE_TO_SLUG } from "@blindfold-chess/features/practice-registry";
import { ROUTE_PLANNER_CHALLENGE_PIECES } from "@blindfold-chess/features/route-planner";

import { hasGuide } from "../guides/content";
import { challengeKeyParams } from "../records/challenge-key-params";
import {
  MOBILE_PRACTICE_MODULES,
  practiceModuleRoute,
} from "../../navigation/practice-modules";

/**
 * Where a requirement row takes the player: a screen of the app (a practice
 * module's setup, a rank's exam, the AI-game setup), or a page of the web
 * app for a challenge the app has no module for.
 */
export type RequirementTarget =
  | { readonly kind: "practice"; readonly pathname: string }
  | { readonly kind: "web"; readonly path: string };

/**
 * Where a game requirement is played: the AI-game setup. A won game's result
 * report carries what the server grades (`buildRankEvidence`), so the game
 * needs nothing else. The setup opens on the player's own per-game
 * settings, which by default already hide the board (`'peek'`).
 */
export const AI_GAME_SETUP_PATH = "/play/ai-game";

/** Whether a requirement asks for a won game against the AI. */
export function isGameRequirement(requirement: RankRequirement): boolean {
  return isGameWinRequirement(requirement);
}

/**
 * The icon of a game requirement wherever it is listed: a flag, after the
 * play tab's crossed flags, where games are played.
 */
export const GAME_REQUIREMENT_ICON = "flag-outline";

/**
 * The in-app guide (教本) of a rank, when it has one: the ranks are the ones
 * the bundled copy of the web's guides holds. 1dan has none — its
 * requirement is a whole game, which the ranks below already prepare for.
 */
export function guidePath(slug: RankSlug): string | undefined {
  return hasGuide(slug) ? `/dojo/guides/${slug}` : undefined;
}

/**
 * The setup params that open a challenge on the key its requirement names,
 * so "Legal moves (Bishop): score 10 or more" opens legal moves with the
 * bishop chosen rather than whichever piece the player practised last:
 * coordinate quiz's `orientation`, legal moves' and route planner's
 * `piece`. The setup writes the value into its saved settings and clears
 * the param (`useSettingParam`). Empty for a challenge without a key
 * (`default`), which leaves the saved settings alone.
 */
function requirementKeyParams(
  menuType: string,
  leaderboardKey: string,
): Record<string, string> {
  // My Records has no route planner filter, so `challengeKeyParams` does
  // not know its key; a requirement does name one.
  if (menuType === "route_planner") {
    return Object.hasOwn(ROUTE_PLANNER_CHALLENGE_PIECES, leaderboardKey)
      ? { piece: leaderboardKey }
      : {};
  }
  return challengeKeyParams(menuType, leaderboardKey);
}

export function requirementTarget(
  requirement: RankRequirement,
): RequirementTarget {
  switch (requirement.type) {
    case "exam_problem":
      // Every problem of a rank's exam is listed on one screen.
      return { kind: "practice", pathname: `/dojo/exams/${requirement.exam}` };
    case "challenge_score": {
      const slug = (MODULE_TO_SLUG as Record<string, string>)[
        requirement.menuType
      ];
      const module = MOBILE_PRACTICE_MODULES.find((m) => m.slug === slug);
      // A challenge the app has no module for falls back to the web page of
      // the practice, so the row still leads somewhere.
      if (!module) return { kind: "web", path: `/practice/${slug ?? ""}` };
      const pathname = `/practice/${practiceModuleRoute(module)}`;
      const query = new URLSearchParams(
        requirementKeyParams(requirement.menuType, requirement.leaderboardKey),
      ).toString();
      return {
        kind: "practice",
        pathname: query === "" ? pathname : `${pathname}?${query}`,
      };
    }
    case "game_publish_win":
    case "game_publish_win_hidden_board":
      return { kind: "practice", pathname: AI_GAME_SETUP_PATH };
  }
}

/**
 * A requirement as one line of copy (`ranks.requirement.*`), used both as a
 * requirement row's title and as the next-step button's label, so it has to
 * fit on one line. The game requirements are therefore shortened from the
 * web's wording to what is asked ("beat the engine with the board hidden");
 * the conditions behind it go in the row's subtitle and, in full, in the
 * AI-game setup's `RankGoalSheet`.
 */
export function requirementLabel(
  requirement: RankRequirement,
  t: TFunction,
): string {
  switch (requirement.type) {
    case "exam_problem":
      return t("ranks.requirement.examProblem", {
        rank: t(`ranks.names.${requirement.exam}`),
        // ranks.requirement.examProblemNames.position_memory / .puzzle
        problem: t(`ranks.requirement.examProblemNames.${requirement.problem}`),
      });
    case "challenge_score": {
      // ranks.challengeNames.square_colors, ranks.challengeNames.legal_moves_king, …
      const nameKey = challengeNameKey(
        requirement.menuType,
        requirement.leaderboardKey,
      );
      return t("ranks.requirement.challengeScore", {
        challengeName: t(`ranks.challengeNames.${nameKey}`),
        minScore: requirement.minScore,
      });
    }
    case "game_publish_win":
      return t("ranks.requirement.gamePublishWin");
    case "game_publish_win_hidden_board":
      return t("ranks.requirement.gamePublishWinHiddenBoard", {
        maxPeeks: requirement.maxPeeks,
      });
  }
}

/** The account's highest rank as a known slug (the server sends a string). */
export function parseHighestRank(
  value: string | null | undefined,
): RankSlug | undefined {
  return isRankSlug(value) ? value : undefined;
}
