import type {
  MobilePuzzle,
  MobilePuzzleResultRequest,
  MobileTitledPositionSummary,
} from "@blindfold-chess/features/mobile-api";
import type { PuzzleSolutionMove } from "@blindfold-chess/features/puzzle";

import { callMobileApi } from "../../auth/api-client";
import {
  hasOptionalLikeCount,
  isRecord,
  isTitledPositionSummary,
  readLastEditedAt,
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
    (body) =>
      isPuzzle(body) ? { ...body, lastEditedAt: readLastEditedAt(body) } : null,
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
