import type { MobileTitledPositionSummary } from "@blindfold-chess/features/mobile-api";

/**
 * Shape checks the feature API modules run on a JSON body before trusting
 * it. The body arrives as `unknown`; these narrow it one field at a time.
 */

/**
 * Any non-null object, arrays included: a field check on the result still
 * rejects an array, so the API modules have never needed to exclude it.
 */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** The `{ id, title, fen }` card the puzzle and memory-position lists send. */
export function isTitledPositionSummary(
  v: unknown,
): v is MobileTitledPositionSummary {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.title === "string" &&
    typeof v.fen === "string"
  );
}

/**
 * Whether a page's `likeCount` (`MobileLikeCount`) is absent, as from a
 * server older than the field, or a count.
 */
export function hasOptionalLikeCount(v: Record<string, unknown>): boolean {
  return v.likeCount === undefined || typeof v.likeCount === "number";
}
