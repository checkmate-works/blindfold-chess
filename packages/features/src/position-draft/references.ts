import type { PositionDraftReferenceReport } from "./types";

/**
 * How many tags opening a draft took off it because they were deleted since
 * it was saved. More than none also means the draft's row still has them, and
 * the server refuses to publish a row like that (`draftTagsChanged`) until
 * the draft is saved again.
 */
export function countDroppedTags(
  report: Pick<
    PositionDraftReferenceReport,
    "droppedThemeIds" | "droppedChunkIds"
  >,
): number {
  return report.droppedThemeIds.length + report.droppedChunkIds.length;
}
