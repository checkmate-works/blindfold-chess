import type {
  MobileProblemHistory,
  MobileProblemRevision,
  MobileProblemRevisionChange,
} from "@blindfold-chess/features/mobile-api";
import type { PuzzleSolutionMove } from "@blindfold-chess/features/puzzle";

import { isRecord } from "../../auth/json-guards";
import { readMobileRecordOrNotFound } from "../../auth/read-mobile-json";
import type { LoadResult } from "../../lib/use-fetched-record";
import type { AuthoredProblem } from "../problem-author/problem-author-api";

export function problemHistoryPath(problem: AuthoredProblem): string {
  const id = encodeURIComponent(problem.id);
  return problem.kind === "puzzle"
    ? `/puzzles/${id}/history`
    : `/position-memory/${id}/history`;
}

const isTextOrNull = (v: unknown): v is string | null =>
  v === null || typeof v === "string";

const isMove = (v: unknown): v is PuzzleSolutionMove =>
  isRecord(v) && typeof v.san === "string" && isTextOrNull(v.note);

const isSolution = (v: unknown): v is PuzzleSolutionMove[][] =>
  Array.isArray(v) &&
  v.every((line: unknown) => Array.isArray(line) && line.every(isMove));

function isChange(v: unknown): v is MobileProblemRevisionChange {
  if (!isRecord(v)) return false;
  switch (v.field) {
    case "title":
    case "description":
      return (
        v.withheld === true || (isTextOrNull(v.from) && isTextOrNull(v.to))
      );
    case "fen":
      return typeof v.from === "string" && typeof v.to === "string";
    case "solution":
      return (
        isSolution(v.from) &&
        isSolution(v.to) &&
        typeof v.notesWithheld === "boolean"
      );
    default:
      return false;
  }
}

function parseRevision(v: unknown): MobileProblemRevision | undefined {
  if (
    !isRecord(v) ||
    typeof v.id !== "string" ||
    typeof v.createdAt !== "string" ||
    !Array.isArray(v.changes)
  ) {
    return undefined;
  }
  return {
    id: v.id,
    createdAt: v.createdAt,
    changes: v.changes.filter(isChange),
  };
}

/**
 * The history in `body`, or `undefined` when it is not of the expected shape.
 *
 * A change this version of the app cannot draw (a field added to the server
 * later, or one of the wrong shape) is dropped, but the edit it belongs to
 * stays, with no changes if that was its only one: the screen then says that
 * this version cannot show it. Dropping the edit as well would hide that the
 * problem was edited at all, which is what the history is read for. The
 * server treats a stored field it does not know in the same way.
 */
export function parseProblemHistory(
  body: unknown,
): MobileProblemHistory | undefined {
  if (!isRecord(body) || !Array.isArray(body.revisions)) return undefined;
  return {
    revisions: body.revisions
      .map(parseRevision)
      .filter((revision) => revision !== undefined),
  };
}

/**
 * The recorded edits of a problem, newest first (`GET /puzzles/[id]/history`,
 * `GET /position-memory/[id]/history`), for whoever the app shows the problem
 * itself: signed out, that is a featured one, so the call goes out without a
 * token too, as the problem's own page does.
 *
 * Never rejects. "notFound" for a problem the viewer is not shown; "failed"
 * for a request that did not reach the server, another non-2xx, or a body of
 * the wrong shape.
 */
export async function fetchProblemHistory(
  problem: AuthoredProblem,
): Promise<LoadResult<MobileProblemHistory>> {
  return readMobileRecordOrNotFound(
    parseProblemHistory,
    problemHistoryPath(problem),
    { tokenOptional: true },
  );
}
