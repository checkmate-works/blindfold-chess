import { getRecentDays } from "@blindfold-chess/features/exp";
import {
  CHALLENGE_MENU_TYPES,
  PRACTICE_MODULE_REGISTRY,
  type ChallengeMenuType,
} from "@blindfold-chess/features/practice-registry";

import {
  MOBILE_PRACTICE_MODULES,
  type MobilePracticeModule,
} from "../../navigation/practice-modules";
import type { ExpActivity } from "./activity-api";

/**
 * The app's practice for an Exp event's module (`legal_moves`, `puzzle`).
 * Every practice is looked up, free play included: Exp comes from all of
 * them, whereas `practiceModuleOf` (My Records) knows only the challenges.
 * Undefined for Exp of no practice (`unknown`, an AI game) or of one the
 * app does not have.
 */
export function activityPracticeOf(
  module: string,
): MobilePracticeModule | undefined {
  const slug = PRACTICE_MODULE_REGISTRY.find(
    (m) => m.slugSnake === module,
  )?.slugKebab;
  return slug
    ? MOBILE_PRACTICE_MODULES.find((m) => m.slug === slug)
    : undefined;
}

/**
 * The challenge My Records can open on for an Exp event's module, so a
 * breakdown row can lead to that practice's records. Undefined for a
 * practice with no challenge mode (position memory,
 * FEN, puzzles and the like) and for Exp of no
 * practice: My Records lists challenge results only, so it has nothing to
 * show for them.
 */
export function activityChallengeOf(
  module: string,
): ChallengeMenuType | undefined {
  return CHALLENGE_MENU_TYPES.find((m) => m === module);
}

/**
 * How many days the chart shows: the web mypage's narrow-screen chart, the
 * one a phone sees there (its wide screens get the year-long heatmap).
 */
export const ACTIVITY_DAYS = 7;

export type ActivityDay = {
  /** UTC calendar day, `YYYY-MM-DD`. */
  day: string;
  exp: number;
};

/** One module's share of the Exp shown, largest first. */
export type ActivityShare = {
  /** Registry menu (`legal_moves`), or `unknown` for Exp of no module. */
  module: string;
  exp: number;
};

/**
 * The last `ACTIVITY_DAYS` UTC days up to the answer's `asOf`, oldest
 * first, each with its total (0 for a day without Exp).
 */
export function activityDays(activity: ExpActivity): ActivityDay[] {
  return getRecentDays(activity.asOf, ACTIVITY_DAYS).map((day) => ({
    day,
    exp: activity.daily[day] ?? 0,
  }));
}

/**
 * The per-module split of `days` added together, largest first, ties in
 * the modules' name order so the list does not reshuffle between loads.
 * Modules that add up to nothing are left out.
 */
export function activityShares(
  activity: ExpActivity,
  days: readonly string[],
): ActivityShare[] {
  const totals = new Map<string, number>();
  for (const day of days) {
    for (const [module, exp] of Object.entries(
      activity.dailyByModule[day] ?? {},
    )) {
      totals.set(module, (totals.get(module) ?? 0) + exp);
    }
  }
  return [...totals]
    .filter(([, exp]) => exp > 0)
    .map(([module, exp]) => ({ module, exp }))
    .sort((a, b) => b.exp - a.exp || a.module.localeCompare(b.module));
}
