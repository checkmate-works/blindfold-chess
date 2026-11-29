import { DASHBOARD_PERIODS } from "@blindfold-chess/features/challenge-records";
import { getRecentDays } from "@blindfold-chess/features/exp";
import {
  CHALLENGE_MENU_TYPES,
  PRACTICE_MODULE_REGISTRY,
  type ChallengeMenuType,
} from "@blindfold-chess/features/practice-registry";
import {
  getPeriodRange,
  type DatePeriod,
} from "@blindfold-chess/features/utils";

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

/** One module's share of the Exp shown, in `activityShares`' order. */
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
 * The per-module split of `days` added together, in two groups: modules
 * with a challenge (`activityChallengeOf`) first, the rest after them. In
 * each group the largest comes first, ties in the modules' name order so
 * the list does not reshuffle between loads. Modules that add up to
 * nothing are left out.
 *
 * @description
 * The grouping follows how the breakdown draws its rows. A module with a
 * challenge is a tappable row ending in a chevron, the others are plain
 * text, so in a list sorted by Exp alone a plain row between two tappable
 * ones leaves its Exp figure further right than its neighbours' and the
 * column of figures looks ragged. Kept apart, each group's figures line up.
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
    .map(([module, exp]) => ({
      module,
      exp,
      plain: activityChallengeOf(module) === undefined,
    }))
    .sort(
      (a, b) =>
        Number(a.plain) - Number(b.plain) ||
        b.exp - a.exp ||
        a.module.localeCompare(b.module),
    )
    .map(({ module, exp }) => ({ module, exp }));
}

/**
 * The My Records period a breakdown row opens on: the first of the
 * dashboard's periods (`DASHBOARD_PERIODS`, shortest first) that holds the
 * newest of `days` on which `module` earned Exp.
 *
 * @description
 * The chart covers the last seven UTC days, while My Records' "This Week"
 * starts on the phone's Monday, so on a Monday last Saturday's Exp lies in
 * "Last Week"; opening on "This Week" would find no run of that challenge
 * and show another one instead. The day stands for one instant, its noon
 * UTC (or `now`, if earlier, for today's Exp seen from west of Greenwich),
 * which falls on that calendar day on any phone within twelve hours of
 * UTC. A run played within a few hours of the phone's Monday midnight can
 * still belong to the neighbouring week. "This Week" when the module
 * earned nothing on those days.
 */
export function activityRecordsPeriod(
  activity: ExpActivity,
  module: string,
  days: readonly string[],
  now: Date = new Date(),
): DatePeriod {
  const latest = days
    .filter((day) => (activity.dailyByModule[day]?.[module] ?? 0) > 0)
    .reduce<string | null>(
      (newest, day) => (newest === null || day > newest ? day : newest),
      null,
    );
  if (latest === null) return "thisWeek";
  const instant = Math.min(
    new Date(`${latest}T12:00:00Z`).getTime(),
    now.getTime(),
  );
  return (
    DASHBOARD_PERIODS.find((period) => {
      const { start, end } = getPeriodRange(period, now);
      return start.getTime() <= instant && instant < end.getTime();
    }) ?? "thisWeek"
  );
}
