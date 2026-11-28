import { callMobileApi } from "../../auth/api-client";

/** A featured position-memory problem as a list row draws it. */
export type MemoryPositionSummary = { id: string; title: string; fen: string };

/** A featured problem's page: the row plus the author's description. */
export type MemoryPosition = MemoryPositionSummary & {
  description: string | null;
};

// As in the puzzles' client: a 2xx is not proof of a JSON body from our API
// (a captive portal can answer 200 with HTML), so every body is read with
// `json().catch(() => undefined)` and checked for the fields the screens use,
// and nothing here rejects.

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function isSummary(v: unknown): v is MemoryPositionSummary {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.title === "string" &&
    typeof v.fen === "string"
  );
}

function isPosition(v: unknown): v is MemoryPosition {
  return (
    isSummary(v) &&
    ((v as Record<string, unknown>).description === null ||
      typeof (v as Record<string, unknown>).description === "string")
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
  const response = await callMobileApi("/position-memory", {
    anonymous: true,
  });
  if (typeof response === "string" || !response.ok) return "failed";
  const body: unknown = await response.json().catch(() => undefined);
  if (!isRecord(body) || !Array.isArray(body.featured)) return "failed";
  return body.featured.filter(isSummary);
}

/**
 * One featured problem; "notFound" if it is not one (no longer featured,
 * deleted). "failed" as for the list.
 */
export async function fetchMemoryPosition(
  id: string,
): Promise<MemoryPosition | "notFound" | "failed"> {
  const response = await callMobileApi(
    `/position-memory/${encodeURIComponent(id)}`,
    { anonymous: true },
  );
  if (typeof response === "string") return "failed";
  if (response.status === 404) return "notFound";
  if (!response.ok) return "failed";
  const body: unknown = await response.json().catch(() => undefined);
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
