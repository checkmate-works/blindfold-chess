import type {
  MobileLeaderboardEntry,
  MobileLeaderboardPlayer,
} from "@blindfold-chess/features/mobile-api";

import { isRecord, parseMobilePlayer } from "../../auth/json-guards";
import type { RankPeriod } from "../records/records-api";
import {
  fetchRankedPage,
  type LeaderboardFailure,
  type RankedPage,
} from "./leaderboard-page";

export type LeaderboardEntry = MobileLeaderboardEntry;
export type LeaderboardPlayer = MobileLeaderboardPlayer;

/** One page of a challenge leaderboard. */
export type LeaderboardPage = RankedPage<LeaderboardEntry>;

/** A row, or `undefined` when any of its fields is missing or mistyped. */
function asEntry(value: unknown): LeaderboardEntry | undefined {
  if (!isRecord(value)) return undefined;
  const { rank, score, incorrectAnswers, timeTaken, self } = value;
  const player = value.player === null ? null : parseMobilePlayer(value.player);
  if (
    typeof rank !== "number" ||
    typeof score !== "number" ||
    typeof incorrectAnswers !== "number" ||
    typeof timeTaken !== "number" ||
    typeof self !== "boolean" ||
    player === undefined
  ) {
    return undefined;
  }
  return { rank, score, incorrectAnswers, timeTaken, player, self };
}

/**
 * One page of a challenge leaderboard (`GET /leaderboard/entries`), as the
 * signed-in member sees it: without the members either side has blocked.
 * Resolves, never rejects.
 */
export async function fetchLeaderboardPage(params: {
  module: string;
  key: string;
  period: RankPeriod;
  page: number;
}): Promise<LeaderboardPage | LeaderboardFailure> {
  const query = new URLSearchParams({
    module: params.module,
    key: params.key,
    period: params.period,
    page: String(params.page),
  });
  return fetchRankedPage(`/leaderboard/entries?${query.toString()}`, asEntry);
}
