import { isStringArray } from "../common/utils";
import { isMoveOperationLog } from "./move-operation-log";
import type { UndoneMoveLog } from "./types";

/**
 * How many refused move texts one move's log keeps
 * (`MoveOperationLog.invalidAttempts`): the earliest ones, while the count of
 * refused moves keeps counting past it. The tracker stops recording at this
 * many, and the server cuts a published log down to it, so a log the client
 * wrote within the cap is published whole.
 */
export const MAX_INVALID_ATTEMPTS = 20;

/**
 * Per-game cap on archived {@link UndoneMoveLog} records. Beyond it new
 * discards stop being archived (earliest kept) while `operationTotals`
 * keeps counting — same earliest-first posture as the per-move
 * `invalidAttempts` cap.
 */
export const MAX_UNDONE_LOGS = 50;

/**
 * Shape guard for {@link UndoneMoveLog} as read from untrusted places
 * (localStorage records, the publish payload). A record must carry at least
 * one of `log` / `pendingInvalidAttempts` — an index alone records nothing.
 */
export function isUndoneMoveLog(value: unknown): value is UndoneMoveLog {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.index !== "number" || !Number.isInteger(v.index) || v.index < 0)
    return false;
  if (v.log === undefined && v.pendingInvalidAttempts === undefined)
    return false;
  if (v.log !== undefined && !isMoveOperationLog(v.log)) return false;
  if (
    v.pendingInvalidAttempts !== undefined &&
    !isStringArray(v.pendingInvalidAttempts)
  ) {
    return false;
  }
  if (v.sans !== undefined && !isStringArray(v.sans)) return false;
  return true;
}
