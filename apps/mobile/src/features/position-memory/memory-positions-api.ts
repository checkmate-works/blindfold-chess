import type {
  MobileMemoryPosition,
  MobileTitledPositionSummary,
} from "@blindfold-chess/features/mobile-api";

import { callMobileApi } from "../../auth/api-client";
import {
  hasOptionalLikeCount,
  isRecord,
  isTitledPositionSummary,
} from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";
import type { LoadResult } from "../../lib/use-fetched-record";

/** A featured position-memory problem as a list row draws it. */
export type MemoryPositionSummary = MobileTitledPositionSummary;

/** A featured problem's page: the row plus the author's description. */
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
 * One featured problem; "notFound" if it is not one (no longer featured,
 * deleted). "failed" as for the list.
 */
export async function fetchMemoryPosition(
  id: string,
): Promise<LoadResult<MemoryPosition>> {
  const result = await readMobileJson(
    `/position-memory/${encodeURIComponent(id)}`,
    { anonymous: true },
  );
  if ("error" in result) {
    return result.status === 404 ? "notFound" : "failed";
  }
  const body = result.body;
  return isPosition(body) ? body : "failed";
}

/**
 * Records a finished run on a featured problem for the signed-in user
 * (free-play EXP, as the web grants for a saved position). Returns false
 * when nothing was recorded (signed out, offline, no longer featured).
 */
export async function saveMemoryPositionResult(input: {
  positionId: string;
  correctCount: number;
  mistakes: number;
}): Promise<boolean> {
  const response = await callMobileApi("/position-memory/results", {
    method: "POST",
    body: input,
  });
  return typeof response !== "string" && response.ok;
}
