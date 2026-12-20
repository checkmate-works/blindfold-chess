import {
  type ChallengeRecord,
  LEADERBOARD_PERIODS,
  type LeaderboardPeriod,
} from "@blindfold-chess/features/challenge-records";
import type {
  MobileLeaderboardBoard,
  MobileOwnRank,
} from "@blindfold-chess/features/mobile-api";
import {
  CHALLENGE_MENU_TYPES,
  MODULE_TO_SLUG,
  type ChallengeMenuType,
} from "@blindfold-chess/features/practice-registry";
import {
  type DatePeriod,
  getPeriodRange,
  getPreviousPeriodRange,
} from "@blindfold-chess/features/utils";

import {
  readMobileJson,
  type MobileReadFailure,
} from "../../auth/read-mobile-json";

export const RANK_PERIODS = LEADERBOARD_PERIODS;
export type RankPeriod = LeaderboardPeriod;

/** One of the user's own leaderboard positions. */
export type OwnRank = MobileOwnRank;

/** One challenge leaderboard, named by its registry module and key. */
export type LeaderboardBoard = MobileLeaderboardBoard;

/** What `fetchOwnRanks` reads of one period. */
export type OwnRanks = {
  /** The boards the user has a place on in the period. */
  ranks: OwnRank[];
  /**
   * Every board there is, in display order; `null` from a server that does
   * not send the list yet.
   */
  boards: LeaderboardBoard[] | null;
  /**
   * The user's place in the Exp ranking in the period; `null` when they have
   * none, and from a server that does not send it yet.
   */
  expRank: number | null;
};

function isBoard(value: unknown): value is LeaderboardBoard {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as LeaderboardBoard).module === "string" &&
    typeof (value as LeaderboardBoard).key === "string"
  );
}

function isOwnRank(value: unknown): value is OwnRank {
  return isBoard(value) && typeof (value as OwnRank).rank === "number";
}

/**
 * The user's own places on the challenge leaderboards in `period`
 * (`GET /leaderboard/ranks`), and the list of every board.
 *
 * @description
 * `boards` came to the response after `ranks`, so both sides of the change
 * keep working: a server that does not send it yet is read with
 * `boards: null`, and the ranks screen then lists only the boards the user
 * is ranked on, as it did before; an app built before `boards` reads only
 * `ranks` and ignores the field. Nothing forces an update of the app either
 * way. `expRank`, added later still, reads as no place when absent. A malformed row is dropped rather than failing the whole answer: the
 * rows are the user's own numbers, and the rest are still right.
 */
export async function fetchOwnRanks(
  period: RankPeriod,
): Promise<OwnRanks | MobileReadFailure> {
  const result = await readMobileJson(`/leaderboard/ranks?period=${period}`);
  if ("error" in result) return { error: result.error };
  const body = result.body as
    { ranks?: unknown; boards?: unknown; expRank?: unknown } | undefined;
  if (!Array.isArray(body?.ranks)) return { error: "serverError" };
  return {
    ranks: body.ranks.filter(isOwnRank),
    boards: Array.isArray(body.boards) ? body.boards.filter(isBoard) : null,
    expRank: typeof body.expRank === "number" ? body.expRank : null,
  };
}

/** The practice slug (`square-colors`) of a registry module, if any. */
export function slugOfModule(module: string): string | undefined {
  return (MODULE_TO_SLUG as Record<string, string>)[module];
}

function asMenu(value: unknown): ChallengeMenuType | null {
  return CHALLENGE_MENU_TYPES.find((m) => m === value) ?? null;
}

function asMenus(value: unknown): ChallengeMenuType[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((v) => asMenu(v) ?? []);
}

/**
 * One result from the API, with `createdAt` parsed back into a `Date`; null
 * when a field is missing or of the wrong type.
 */
function asRecord(value: unknown): ChallengeRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const r = value as Record<string, unknown>;
  const createdAt =
    typeof r.createdAt === "string" ? new Date(r.createdAt) : undefined;
  if (
    typeof r.id !== "string" ||
    typeof r.menuType !== "string" ||
    typeof r.leaderboardKey !== "string" ||
    typeof r.score !== "number" ||
    typeof r.incorrectAnswers !== "number" ||
    typeof r.timeTaken !== "number" ||
    !createdAt ||
    Number.isNaN(createdAt.getTime())
  ) {
    return null;
  }
  return {
    id: r.id,
    menuType: r.menuType,
    leaderboardKey: r.leaderboardKey,
    score: r.score,
    incorrectAnswers: r.incorrectAnswers,
    timeTaken: r.timeTaken,
    createdAt,
  };
}

function asRecords(value: unknown): ChallengeRecord[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((v) => asRecord(v) ?? []);
}

/** The JSON body of a GET, or the failure in its place. */
async function getJson(
  path: string,
): Promise<Record<string, unknown> | MobileReadFailure> {
  const result = await readMobileJson(path);
  if ("error" in result) return { error: result.error };
  const body: unknown = result.body;
  return typeof body === "object" && body !== null
    ? (body as Record<string, unknown>)
    : { error: "serverError" };
}

function isFailure(body: object): body is MobileReadFailure {
  return "error" in body;
}

/** The dashboard for one period, as the web's My Records loads it. */
export type RecordsDashboard = {
  /** Menus with at least one result in the period, in the registry's order. */
  availableMenuTypes: ChallengeMenuType[];
  /** The menu `sessions` belong to: the preferred one when it has results. */
  selectedMenu: ChallengeMenuType | null;
  sessions: ChallengeRecord[];
  /** The same menu's results in the period before, for the comparisons. */
  previousSessions: ChallengeRecord[];
};

/**
 * The user's results of `period` (and of the period before it) for
 * `preferredMenu`. The period's edges are taken on the phone, in its own
 * timezone, as the web takes them in the browser's.
 */
export async function fetchRecordsDashboard(
  period: DatePeriod,
  preferredMenu: ChallengeMenuType | null,
): Promise<RecordsDashboard | MobileReadFailure> {
  const current = getPeriodRange(period);
  const previous = getPreviousPeriodRange(period);
  const query = new URLSearchParams({
    currentStart: current.start.toISOString(),
    currentEnd: current.end.toISOString(),
    previousStart: previous.start.toISOString(),
    previousEnd: previous.end.toISOString(),
  });
  if (preferredMenu) query.set("menu", preferredMenu);

  const body = await getJson(`/records/dashboard?${query.toString()}`);
  if (isFailure(body)) return body;
  const availableMenuTypes = asMenus(body.availableMenuTypes);
  const sessions = asRecords(body.sessions);
  const previousSessions = asRecords(body.previousSessions);
  if (!availableMenuTypes || !sessions || !previousSessions) {
    return { error: "serverError" };
  }
  return {
    availableMenuTypes,
    selectedMenu: asMenu(body.selectedMenu),
    sessions,
    previousSessions,
  };
}

/** One page of the full results list, as the web's results page shows it. */
export type RecordsResultsPage = {
  items: ChallengeRecord[];
  page: number;
  totalPages: number;
  /** The menu listed, or null for every menu. */
  menu: ChallengeMenuType | null;
  /** The key listed: the most recent one for a keyed menu asked with none. */
  key: string | null;
  /** Every menu the user has results for, all time. */
  availableMenuTypes: ChallengeMenuType[];
};

export async function fetchRecordsResults(params: {
  page: number;
  menu: ChallengeMenuType | null;
  key: string | null;
}): Promise<RecordsResultsPage | MobileReadFailure> {
  const query = new URLSearchParams({ page: String(params.page) });
  if (params.menu) {
    query.set("menu", params.menu);
    if (params.key) query.set("key", params.key);
  }
  const body = await getJson(`/records/results?${query.toString()}`);
  if (isFailure(body)) return body;
  const items = asRecords(body.items);
  const availableMenuTypes = asMenus(body.availableMenuTypes);
  if (
    !items ||
    !availableMenuTypes ||
    typeof body.page !== "number" ||
    typeof body.totalPages !== "number"
  ) {
    return { error: "serverError" };
  }
  return {
    items,
    page: body.page,
    totalPages: body.totalPages,
    menu: asMenu(body.menu),
    key: typeof body.key === "string" ? body.key : null,
    availableMenuTypes,
  };
}
