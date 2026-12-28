import { isNonNegativeInteger } from "@blindfold-chess/features/common";
import type {
  MobilePuzzle,
  MobilePuzzleCatalogItem,
  MobilePuzzleResultRequest,
  MobilePuzzleSort,
  MobileTitledPositionSummary,
} from "@blindfold-chess/features/mobile-api";
import type { PuzzleSolutionMove } from "@blindfold-chess/features/puzzle";

import { callMobileApi } from "../../auth/api-client";
import {
  hasOptionalLikeCount,
  isRecord,
  isTitledPositionSummary,
  parseMobilePlayer,
} from "../../auth/json-guards";
import {
  readMobileJson,
  readMobileRecordOrNotFound,
} from "../../auth/read-mobile-json";
import type { LoadResult } from "../../lib/use-fetched-record";

export type PuzzleSummary = MobileTitledPositionSummary;

export type Puzzle = MobilePuzzle;

// A 2xx is not proof of a JSON body from our API: a captive portal or a
// proxy can answer with an HTML page and a 200. So every body below is read
// with `response.json().catch(() => undefined)` and checked for the fields
// the screens use; anything else becomes "failed". Letting `json()` reject
// instead would leave the caller's promise unhandled — the screens have no
// `.catch`, so the list's pull-to-refresh spinner would never stop.

function isSolutionMove(v: unknown): v is PuzzleSolutionMove {
  return (
    isRecord(v) &&
    typeof v.san === "string" &&
    (v.note === null || typeof v.note === "string")
  );
}

function isPuzzle(v: unknown): v is Puzzle {
  return (
    isRecord(v) &&
    (v.description === null || typeof v.description === "string") &&
    hasOptionalLikeCount(v) &&
    Array.isArray(v.solutions) &&
    v.solutions.every(
      (line: unknown) => Array.isArray(line) && line.every(isSolutionMove),
    ) &&
    isTitledPositionSummary(v)
  );
}

/**
 * The Daily Puzzle and the featured puzzles (`GET /puzzles`, public).
 *
 * Never rejects. "failed" covers a request that did not reach the server, a
 * non-2xx, and a 2xx whose body is not JSON, has no `featured` array, or has
 * a `daily` that is neither null nor a puzzle summary. Featured entries
 * missing a field are dropped rather than failing the whole list.
 */
export async function fetchPuzzleList(): Promise<
  { daily: PuzzleSummary | null; featured: PuzzleSummary[] } | "failed"
> {
  const result = await readMobileJson("/puzzles", { anonymous: true });
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isRecord(body) || !Array.isArray(body.featured)) return "failed";
  const daily = body.daily ?? null;
  if (daily !== null && !isTitledPositionSummary(daily)) return "failed";
  return { daily, featured: body.featured.filter(isTitledPositionSummary) };
}

/** One row of the list of what members submitted. */
export type CatalogPuzzle = MobilePuzzleCatalogItem;

/**
 * One row of an answer, or `null` when it is not of the expected shape. The
 * author may be `null` on another member's puzzle: a featured one stays in
 * the list when its author cannot be named.
 */
function asCatalogPuzzle(v: unknown): CatalogPuzzle | null {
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
 * One page of the puzzles members submitted, in the order `sort`
 * (`GET /puzzles/browse`), for a signed-in member with a username.
 *
 * Never rejects; every failure is "failed". A malformed row is dropped
 * rather than failing the page.
 */
export async function fetchPuzzleCatalog(
  sort: MobilePuzzleSort,
  page: number,
): Promise<
  { problems: CatalogPuzzle[]; page: number; hasMore: boolean } | "failed"
> {
  const result = await readMobileJson(
    `/puzzles/browse?sort=${sort}&page=${page}`,
  );
  if ("error" in result) return "failed";
  const { body } = result;
  if (
    !isRecord(body) ||
    !Array.isArray(body.puzzles) ||
    typeof body.hasMore !== "boolean"
  ) {
    return "failed";
  }
  return {
    problems: body.puzzles.flatMap((p: unknown) => asCatalogPuzzle(p) ?? []),
    page,
    hasMore: body.hasMore,
  };
}

export type PuzzleList = {
  daily: PuzzleSummary | null;
  featured: PuzzleSummary[];
};

/** Whether `v` is a `fetchPuzzleList` answer: for the copy kept on the device. */
export function isPuzzleList(v: unknown): v is PuzzleList {
  return (
    isRecord(v) &&
    (v.daily === null || isTitledPositionSummary(v.daily)) &&
    Array.isArray(v.featured) &&
    v.featured.every(isTitledPositionSummary)
  );
}

/**
 * One puzzle with its solution lines: a featured one, the viewer's own, or
 * for a member one whose text passed the check; "notFound" for any other.
 *
 * Never rejects. "failed" covers a request that did not reach the server, a
 * non-2xx other than 404, and a 2xx whose body is not JSON or lacks a field
 * the puzzle screen reads (id, title, fen, description, and every solution
 * move's san and note).
 */
export async function fetchPuzzle(id: string): Promise<LoadResult<Puzzle>> {
  return readMobileRecordOrNotFound(
    (body) => (isPuzzle(body) ? body : null),
    `/puzzles/${encodeURIComponent(id)}`,
    { tokenOptional: true },
  );
}

/**
 * Records a solved puzzle for the signed-in user (free-play EXP, as on the
 * web). Returns false when nothing was recorded (signed out, offline).
 */
export async function savePuzzleResult(
  input: MobilePuzzleResultRequest,
): Promise<boolean> {
  const response = await callMobileApi("/puzzles/results", {
    method: "POST",
    body: input,
  });
  return typeof response !== "string" && response.ok;
}
