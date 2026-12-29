import type {
  MobileMemoryPosition,
  MobilePositionMemoryResultRequest,
  MobileTitledPositionSummary,
} from "@blindfold-chess/features/mobile-api";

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

/** A featured position-memory problem as a list row draws it. */
export type MemoryPositionSummary = MobileTitledPositionSummary;

/** A problem's page: the row plus the author's description. */
export type MemoryPosition = MobileMemoryPosition;

// As in the puzzles' client: a 2xx is not proof of a JSON body from our API
// (a captive portal can answer 200 with HTML), so every body is read with
// `json().catch(() => undefined)` and checked for the fields the screens use,
// and nothing here rejects.

function isPosition(v: unknown): v is MemoryPosition {
  return (
    isTitledPositionSummary(v) &&
    ((v as Record<string, unknown>).description === null ||
      typeof (v as Record<string, unknown>).description === "string") &&
    hasOptionalLikeCount(v as Record<string, unknown>)
  );
}

/**
 * The featured position-memory problems (`GET /position-memory`, public).
 * "failed" for a request that did not reach the server, a non-2xx, or a body
 * without a `featured` array; entries missing a field are dropped.
 */
export async function fetchMemoryPositionList(): Promise<
  MemoryPositionSummary[] | "failed"
> {
  const result = await readMobileJson("/position-memory", {
    anonymous: true,
  });
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isRecord(body) || !Array.isArray(body.featured)) return "failed";
  return body.featured.filter(isTitledPositionSummary);
}

/**
 * One problem: a featured one, the viewer's own, or for a member one whose
 * text passed the check; "notFound" for any other. "failed" as for the list.
 */
export async function fetchMemoryPosition(
  id: string,
): Promise<LoadResult<MemoryPosition>> {
  return readMobileRecordOrNotFound(
    (body) =>
      isPosition(body)
        ? { ...body, lastEditedAt: readLastEditedAt(body) }
        : null,
    `/position-memory/${encodeURIComponent(id)}`,
    { tokenOptional: true },
  );
}

/**
 * Records a finished run on a problem for the signed-in user
 * (free-play EXP, as the web grants for a saved position). Returns false
 * when nothing was recorded (signed out, offline, no longer shown).
 */
export async function saveMemoryPositionResult(
  input: MobilePositionMemoryResultRequest,
): Promise<boolean> {
  const response = await callMobileApi("/position-memory/results", {
    method: "POST",
    body: input,
  });
  return typeof response !== "string" && response.ok;
}
