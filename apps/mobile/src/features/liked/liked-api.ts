import {
  MOBILE_LIKED_KINDS,
  type MobileLikedKind,
  type MobileLikedProblemsPage,
} from "@blindfold-chess/features/mobile-api";

import {
  isPageWithMore,
  isRecord,
  isTitledPositionSummary,
} from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";
import { PROBLEM_API_PATHS } from "../../lib/problem-api-path";

export const LIKED_KINDS = MOBILE_LIKED_KINDS;
export type LikedKind = MobileLikedKind;
export type LikedProblemsPage = MobileLikedProblemsPage;
export type LikedProblem = LikedProblemsPage["problems"][number];

async function fetchLikedProblems(
  path: string,
  page: number,
): Promise<LikedProblemsPage | "failed"> {
  const result = await readMobileJson(`${path}?page=${page}`);
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isPageWithMore(body, "problems")) {
    return "failed";
  }
  return {
    problems: body.problems.filter(isTitledPositionSummary),
    page: body.page,
    hasMore: body.hasMore,
  };
}

/**
 * One page of the puzzles the viewer liked, the latest like first. Never
 * rejects; an entry missing a field is dropped rather than failing the page.
 */
export const fetchLikedPuzzles = (page: number) =>
  fetchLikedProblems(`${PROBLEM_API_PATHS.puzzle}/liked`, page);

/** {@link fetchLikedPuzzles} for position-memory problems. */
export const fetchLikedMemoryPositions = (page: number) =>
  fetchLikedProblems(`${PROBLEM_API_PATHS.memoryPosition}/liked`, page);

/**
 * The kind of the viewer's latest like, or `null` when they have none the
 * app lists or it cannot be read. Never rejects.
 */
export async function fetchLatestLikedKind(): Promise<LikedKind | null> {
  const result = await readMobileJson("/likes/latest");
  if ("error" in result || !isRecord(result.body)) return null;
  const { kind } = result.body;
  return LIKED_KINDS.find((known) => known === kind) ?? null;
}
