import type {
  MobileOwnProblemSummary,
  MobileOwnProblemsPage,
  MobilePublishedCounts,
} from "@blindfold-chess/features/mobile-api";

import { isRecord, isTitledPositionSummary } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";
import type { AuthoredProblem } from "../problem-author/problem-author-api";

export type OwnProblem = MobileOwnProblemSummary;
export type OwnProblemsPage = MobileOwnProblemsPage;
export type PublishedCounts = MobilePublishedCounts;

/** The two kinds of problem a member publishes. */
export type OwnProblemKind = AuthoredProblem["kind"];

/**
 * Where each kind is: its directory under `/practice`, the same in the app
 * and on the web, and its list on the mobile API.
 */
export const OWN_PROBLEM_ROUTES = {
  puzzle: { practice: "/practice/puzzle", api: "/puzzles/mine" },
  memoryPosition: {
    practice: "/practice/position-memory",
    api: "/position-memory/mine",
  },
} as const satisfies Record<OwnProblemKind, { practice: string; api: string }>;

function isOwnProblem(v: unknown): v is OwnProblem {
  if (!isRecord(v)) return false;
  return (
    typeof v.createdAt === "string" &&
    typeof v.likeCount === "number" &&
    typeof v.commentCount === "number" &&
    isTitledPositionSummary(v)
  );
}

/**
 * One page of the viewer's own published problems, newest first. Never
 * rejects; an entry missing a field is dropped rather than failing the page.
 */
export async function fetchOwnProblems(
  kind: OwnProblemKind,
  page: number,
): Promise<OwnProblemsPage | "failed"> {
  const result = await readMobileJson(
    `${OWN_PROBLEM_ROUTES[kind].api}?page=${page}`,
  );
  if ("error" in result) return "failed";
  const body = result.body;
  if (
    !isRecord(body) ||
    !Array.isArray(body.problems) ||
    typeof body.page !== "number" ||
    typeof body.hasMore !== "boolean"
  ) {
    return "failed";
  }
  return {
    problems: body.problems.filter(isOwnProblem),
    page: body.page,
    hasMore: body.hasMore,
  };
}

/** How many of each kind the viewer has published. Never rejects. */
export async function fetchPublishedCounts(): Promise<
  PublishedCounts | "failed"
> {
  const result = await readMobileJson("/published-counts");
  if ("error" in result) return "failed";
  const body = result.body;
  if (
    !isRecord(body) ||
    typeof body.puzzles !== "number" ||
    typeof body.memoryPositions !== "number" ||
    typeof body.games !== "number"
  ) {
    return "failed";
  }
  return {
    puzzles: body.puzzles,
    memoryPositions: body.memoryPositions,
    games: body.games,
    // Absent from a server that predates chunks, and left absent then, so
    // the row shows a dash rather than a 0 that is not known to be true.
    ...(typeof body.chunks === "number" ? { chunks: body.chunks } : {}),
  };
}
