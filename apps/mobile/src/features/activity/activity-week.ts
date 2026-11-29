import { DASHBOARD_PERIODS } from "@blindfold-chess/features/challenge-records";
import {
  RANK_SLUGS,
  rankForPracticeMenuType,
} from "@blindfold-chess/features/dojo-ranks";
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

/** The module the breakdown files Exp of no practice the app has under. */
export const ACTIVITY_OTHER_MODULE = "unknown";

/**
 * The per-module split of `days` added together, ordered for the breakdown:
 * modules with a challenge (`activityChallengeOf`) first, then the other
 * practices, then "Other". Within each group the easiest practice comes
 * first, by the dojo rank it belongs to (`rankForPracticeMenuType`, mukyu
 * first; a practice no rank asks for after the ranked ones), and within a
 * rank in the practice tab's order (`MOBILE_PRACTICE_MODULES`). Exp of no
 * practice the app has (an AI game's `unknown`, a practice only the web
 * has) is one "Other" share under `ACTIVITY_OTHER_MODULE`, since each would
 * otherwise be a row of the same name. Modules that add up to nothing are
 * left out.
 *
 * @description
 * The order is fixed rather than by Exp so that a practice keeps its place
 * from day to day and the list reads like the practice tab. Tappable rows
 * lead because the breakdown is also a way into My Records; "Other" is
 * last because it is the remainder, not a practice.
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
      const key = activityPracticeOf(module) ? module : ACTIVITY_OTHER_MODULE;
      totals.set(key, (totals.get(key) ?? 0) + exp);
    }
  }
  return [...totals]
    .filter(([, exp]) => exp > 0)
    .map(([module, exp]) => ({ module, exp, order: shareOrder(module) }))
    .sort((a, b) => compareOrder(a.order, b.order))
    .map(({ module, exp }) => ({ module, exp }));
}

/**
 * A module's sort key for `activityShares`: its group (challenge, other
 * practice, "Other"), its rank's place on the ladder (past the last rank
 * when no rank asks for it), and its place in the practice tab.
 */
function shareOrder(module: string): readonly number[] {
  const practice = activityPracticeOf(module);
  if (!practice) return [2, 0, 0];
  const rank = rankForPracticeMenuType(module);
  return [
    activityChallengeOf(module) ? 0 : 1,
    rank ? RANK_SLUGS.indexOf(rank) : RANK_SLUGS.length,
    MOBILE_PRACTICE_MODULES.indexOf(practice),
  ];
}

function compareOrder(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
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
