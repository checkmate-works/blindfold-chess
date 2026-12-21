import type { TFunction } from "i18next";
import { leaderboardBoardTitle } from "@blindfold-chess/features/challenge-records";

import { MOBILE_PRACTICE_MODULES } from "../../navigation/practice-modules";
import {
  RANK_PERIODS,
  slugOfModule,
  type RankPeriod,
} from "../records/records-api";

/** The board a leaderboard screen shows, read from its route. */
export type LeaderboardRoute = {
  /** Registry module (`square_colors`, …). */
  module: string;
  /** The board within the module (`default`, `white`, `knight`, …). */
  key: string;
  /** The period the screen opens on. */
  period: RankPeriod;
};

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * The board named by the route's params (`/leaderboard/<module>/<key>`,
 * `?period=`), or `null` when they name none the app knows.
 *
 * Route params arrive as strings typed by whoever built the link, so each is
 * checked: a module must be one the registry has a page for, a key any
 * non-empty string (the server knows the key table and refuses one it does
 * not have), and a period, when given, one of the three. A missing period
 * opens all time. The screen draws a `null` as a board that failed to load.
 */
export function parseLeaderboardRoute(params: {
  module?: string | string[];
  key?: string | string[];
  period?: string | string[];
}): LeaderboardRoute | null {
  const module = single(params.module);
  const key = single(params.key);
  const period =
    params.period === undefined ? "all-time" : single(params.period);
  if (!module || slugOfModule(module) === undefined || !key) return null;
  const known = RANK_PERIODS.find((p) => p === period);
  return known ? { module, key, period: known } : null;
}

/**
 * A board's name: the practice's title, and the key's name after a dot for
 * a module with more than one board ("Legal Moves · Knight").
 */
export function boardTitle(t: TFunction, module: string, key: string): string {
  const slug = slugOfModule(module);
  const practice = MOBILE_PRACTICE_MODULES.find((m) => m.slug === slug);
  const name = practice ? t(`practice.${practice.i18nKey}.title`) : module;
  // records.keys.{white,black,random,king,queen,rook,bishop,knight,pawn}
  return leaderboardBoardTitle(
    name,
    key === "default" ? null : t(`records.keys.${key}`, { defaultValue: key }),
  );
}
