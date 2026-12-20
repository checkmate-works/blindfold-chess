import type {
  MobileExpLeaderboardEntry,
  MobileLeaderboardPlayer,
} from "@blindfold-chess/features/mobile-api";

import { callMobileApi, failureCodeOf } from "../../auth/api-client";
import type { RankPeriod } from "../records/records-api";
import type { LeaderboardFailure } from "./leaderboard-api";

export type ExpLeaderboardEntry = MobileExpLeaderboardEntry;

/** One page of the Exp ranking, as the screen draws it. */
export type ExpLeaderboardPage = {
  page: number;
  pageSize: number;
  /**
   * Everyone listed, blocked members included: the next page is asked for
   * while `page * pageSize < totalCount`, never by how many rows came back.
   */
  totalCount: number;
  entries: ExpLeaderboardEntry[];
  /** The viewer's own row when it is not among `entries`. */
  viewerEntry: ExpLeaderboardEntry | null;
  /** The viewer opted out of the leaderboards, so they have no row. */
  viewerHidden: boolean;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * The member a row names, rebuilt from the fields the app draws (the id,
 * the two names and the avatar), as a challenge board's rows are
 * (`leaderboard-api.ts`): nothing else of another member reaches a
 * component, and an avatar that is not a string reads as none.
 */
function asPlayer(value: unknown): MobileLeaderboardPlayer | null | undefined {
  if (value === null) return null;
  if (!isObject(value)) return undefined;
  const { userId, username, displayName } = value;
  if (
    typeof userId !== "string" ||
    typeof username !== "string" ||
    (displayName !== null && typeof displayName !== "string")
  ) {
    return undefined;
  }
  const avatarUrl =
    typeof value.avatarUrl === "string" ? value.avatarUrl : null;
  return { userId, username, displayName, avatarUrl };
}

/** A row, or `undefined` when any of its fields is missing or mistyped. */
function asEntry(value: unknown): ExpLeaderboardEntry | undefined {
  if (!isObject(value)) return undefined;
  const { rank, totalExp, level, self } = value;
  const player = asPlayer(value.player);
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
 * The page in `body`, or `undefined` when anything in it is not of the
 * expected shape. One malformed row fails the whole page, so that no
 * member's name is ever drawn beside another's numbers.
 */
export function parseExpLeaderboardPage(
  body: unknown,
): ExpLeaderboardPage | undefined {
  if (!isObject(body) || !Array.isArray(body.entries)) return undefined;
  const { page, pageSize, totalCount, viewerHidden } = body;
  if (
    typeof page !== "number" ||
    typeof pageSize !== "number" ||
    typeof totalCount !== "number" ||
    typeof viewerHidden !== "boolean"
  ) {
    return undefined;
  }
  const entries: ExpLeaderboardEntry[] = [];
  for (const value of body.entries) {
    const entry = asEntry(value);
    if (!entry) return undefined;
    entries.push(entry);
  }
  const viewerEntry =
    body.viewerEntry === null ? null : asEntry(body.viewerEntry);
  if (viewerEntry === undefined) return undefined;
  return { page, pageSize, totalCount, entries, viewerEntry, viewerHidden };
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
  const response = await callMobileApi(`/leaderboard/exp?${query.toString()}`);
  const code = await failureCodeOf(response);
  if (code !== null || typeof response === "string") {
    switch (code) {
      case "signedOut":
      case "profileRequired":
      case "offline":
      case "unavailable":
        return { error: code };
      default:
        return { error: "serverError" };
    }
  }
  const body: unknown = await response.json().catch(() => undefined);
  return parseExpLeaderboardPage(body) ?? { error: "serverError" };
}
