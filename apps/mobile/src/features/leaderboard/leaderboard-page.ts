import { callMobileApi, failureCodeOf } from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";

/** One page of a leaderboard of `E` rows, as its screen draws it. */
export type RankedPage<E> = {
  page: number;
  pageSize: number;
  /**
   * Everyone on the board, blocked members included: the next page is
   * asked for while `page * pageSize < totalCount`, never by how many rows
   * came back, since rows of blocked members are left out of a page.
   */
  totalCount: number;
  entries: E[];
  /** The viewer's own row when it is not among `entries`. */
  viewerEntry: E | null;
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

/**
 * The page in `body`, its rows read by `asEntry`, or `undefined` when
 * anything in it is not of the expected shape. One malformed row fails the
 * whole page instead of being dropped: a page with a row silently missing
 * would draw other members' ranks with a gap no one could explain, and a
 * half-read row could put one member's name beside another's score.
 */
function parseRankedPage<E>(
  body: unknown,
  asEntry: (value: unknown) => E | undefined,
): RankedPage<E> | undefined {
  if (!isRecord(body) || !Array.isArray(body.entries)) return undefined;
  const { page, pageSize, totalCount, viewerHidden } = body;
  if (
    typeof page !== "number" ||
    typeof pageSize !== "number" ||
    typeof totalCount !== "number" ||
    typeof viewerHidden !== "boolean"
  ) {
    return undefined;
  }
  const entries: E[] = [];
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

/** Whether a page after `page` exists. */
export function hasNextPage(
  page: Pick<RankedPage<unknown>, "page" | "pageSize" | "totalCount">,
): boolean {
  return page.page * page.pageSize < page.totalCount;
}

/**
 * One page of the leaderboard at `path`, as the signed-in member sees it:
 * without the members either side has blocked. `asEntry` reads one row, or
 * `undefined` when any of its fields is missing or mistyped. Resolves, never
 * rejects.
 */
export async function fetchRankedPage<E>(
  path: string,
  asEntry: (value: unknown) => E | undefined,
): Promise<RankedPage<E> | LeaderboardFailure> {
  const response = await callMobileApi(path);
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
  return parseRankedPage(body, asEntry) ?? { error: "serverError" };
}
