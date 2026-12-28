import { isNonNegativeInteger } from "@blindfold-chess/features/common";
import type {
  MobileProblemCatalogItem,
  MobileProblemSort,
} from "@blindfold-chess/features/mobile-api";

import {
  isRecord,
  isTitledPositionSummary,
  parseMobilePlayer,
} from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";
import type { OwnProblemKind } from "../own-problems/own-problems-api";

const BROWSE_PATHS = {
  puzzle: "/puzzles/browse",
  memoryPosition: "/position-memory/browse",
} as const satisfies Record<OwnProblemKind, string>;

/** One row of a list of what members submitted. */
export type CatalogProblem = MobileProblemCatalogItem;

/**
 * One row of an answer, or `null` when it is not of the expected shape. The
 * author may be `null` on another member's problem: a featured one stays in
 * the list when its author cannot be named.
 */
function asCatalogProblem(v: unknown): CatalogProblem | null {
  // The guard narrows what it is given to a summary, so it gets a name of
  // its own and `v` keeps its other fields.
  const summary = v;
  if (
    !isRecord(v) ||
    !isTitledPositionSummary(summary) ||
    (v.description !== null && typeof v.description !== "string") ||
    typeof v.createdAt !== "string" ||
    typeof v.self !== "boolean" ||
    typeof v.checked !== "boolean" ||
    !isNonNegativeInteger(v.likeCount) ||
    typeof v.liked !== "boolean" ||
    !isNonNegativeInteger(v.commentCount)
  ) {
    return null;
  }
  return {
    id: summary.id,
    title: summary.title,
    fen: summary.fen,
    description: v.description,
    createdAt: v.createdAt,
    author: v.self ? null : (parseMobilePlayer(v.author) ?? null),
    self: v.self,
    // Another member's is sent only once checked, whatever the field says.
    checked: v.self ? v.checked : true,
    likeCount: v.likeCount,
    liked: v.liked,
    commentCount: v.commentCount,
  };
}

/**
 * One page of the problems of `kind` members submitted, in the order `sort`
 * (`GET /puzzles/browse`, `GET /position-memory/browse`), for a signed-in
 * member with a username.
 *
 * Never rejects; every failure is "failed". A malformed row is dropped
 * rather than failing the page.
 */
export async function fetchProblemCatalog(
  kind: OwnProblemKind,
  sort: MobileProblemSort,
  page: number,
): Promise<
  { problems: CatalogProblem[]; page: number; hasMore: boolean } | "failed"
> {
  const result = await readMobileJson(
    `${BROWSE_PATHS[kind]}?sort=${sort}&page=${page}`,
  );
  if ("error" in result) return "failed";
  const { body } = result;
  if (
    !isRecord(body) ||
    !Array.isArray(body.problems) ||
    typeof body.hasMore !== "boolean"
  ) {
    return "failed";
  }
  return {
    problems: body.problems.flatMap((p: unknown) => asCatalogProblem(p) ?? []),
    page,
    hasMore: body.hasMore,
  };
}
