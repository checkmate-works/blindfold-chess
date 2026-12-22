import type { MobileExpLeaderboardEntry } from "@blindfold-chess/features/mobile-api";

import { isRecord, parseMobilePlayer } from "../../auth/json-guards";
import type { RankPeriod } from "../records/records-api";
import {
  fetchRankedPage,
  type LeaderboardFailure,
  type RankedPage,
} from "./leaderboard-page";

export type ExpLeaderboardEntry = MobileExpLeaderboardEntry;

/** One page of the Exp ranking. */
export type ExpLeaderboardPage = RankedPage<ExpLeaderboardEntry>;

/** A row, or `undefined` when any of its fields is missing or mistyped. */
function asEntry(value: unknown): ExpLeaderboardEntry | undefined {
  if (!isRecord(value)) return undefined;
  const { rank, totalExp, level, self } = value;
  const player = value.player === null ? null : parseMobilePlayer(value.player);
  if (
    typeof rank !== "number" ||
    typeof totalExp !== "number" ||
    typeof level !== "number" ||
    typeof self !== "boolean" ||
    player === undefined
  ) {
    return undefined;
  }
  return { rank, totalExp, level, player, self };
}

/**
 * One page of the Exp ranking (`GET /leaderboard/exp`), as the signed-in
 * member sees it: without the members either side has blocked. Resolves,
 * never rejects; fails as a challenge board's page does.
 */
export async function fetchExpLeaderboardPage(params: {
  period: RankPeriod;
  page: number;
}): Promise<ExpLeaderboardPage | LeaderboardFailure> {
  const query = new URLSearchParams({
    period: params.period,
    page: String(params.page),
  });
  return fetchRankedPage(`/leaderboard/exp?${query.toString()}`, asEntry);
}
