import type {
  MobileLeaderboardEntry,
  MobileLeaderboardPlayer,
} from "@blindfold-chess/features/mobile-api";

import { callMobileApi, failureCodeOf } from "../../auth/api-client";
import type { RankPeriod } from "../records/records-api";

export type LeaderboardEntry = MobileLeaderboardEntry;
export type LeaderboardPlayer = MobileLeaderboardPlayer;

/** One page of a challenge leaderboard, as the screen draws it. */
export type LeaderboardPage = {
  page: number;
  pageSize: number;
  /**
   * Everyone on the board, blocked members included: the next page is
   * asked for while `page * pageSize < totalCount`, never by how many rows
   * came back, since rows of blocked members are left out of a page.
   */
  totalCount: number;
  entries: LeaderboardEntry[];
  /** The viewer's own row when it is not among `entries`. */
  viewerEntry: LeaderboardEntry | null;
  /** The viewer opted out of the leaderboards, so they have no row. */
  viewerHidden: boolean;
};

/**
 * Why there is no page.
 *
 * - `signedOut` / `profileRequired` — the board is open only to a member
 *   with a username, who can report and block what it shows; the screen
 *   offers sign-up or the username instead.
 * - `offline` / `unavailable` — the call produced no response.
 * - `serverError` — any other refusal (a suspended account, a board the
 *   server does not know) or an answer of the wrong shape.
 */
export type LeaderboardFailure = {
  error:
    "signedOut" | "profileRequired" | "offline" | "unavailable" | "serverError";
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * The member a row names, rebuilt from the fields the app draws: the id,
 * the two names and the avatar. A field the server may add later is not
 * carried over: the app shows of another member only what passed a check
 * when it was written, so nothing else of theirs reaches a component.
 *
 * `avatarUrl` is the one field a row does without: the server sends it only
 * for an avatar that passed its image check, and an older server sends none.
 * Anything but a string reads as no avatar (null) instead of failing the
 * page, since the row then draws the placeholder and names the right member
 * all the same.
 */
function asPlayer(value: unknown): LeaderboardPlayer | null | undefined {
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
function asEntry(value: unknown): LeaderboardEntry | undefined {
  if (!isObject(value)) return undefined;
  const { rank, score, incorrectAnswers, timeTaken, self } = value;
  const player = asPlayer(value.player);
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
 * The page in `body`, or `undefined` when anything in it is not of the
 * expected shape. One malformed row fails the whole page instead of being
 * dropped: a page with a row silently missing would draw other members'
 * ranks with a gap no one could explain, and a half-read row could put one
 * member's name beside another's score.
 */
export function parseLeaderboardPage(
  body: unknown,
): LeaderboardPage | undefined {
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
  const entries: LeaderboardEntry[] = [];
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

/** Whether a page after `page` exists, on a challenge board or the Exp ranking. */
export function hasNextPage(
  page: Pick<LeaderboardPage, "page" | "pageSize" | "totalCount">,
): boolean {
  return page.page * page.pageSize < page.totalCount;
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
  const response = await callMobileApi(
    `/leaderboard/entries?${query.toString()}`,
  );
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
  return parseLeaderboardPage(body) ?? { error: "serverError" };
}
