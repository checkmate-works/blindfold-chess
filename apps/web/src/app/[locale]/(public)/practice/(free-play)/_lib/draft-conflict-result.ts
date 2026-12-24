/**
 * What saving or publishing a server draft answers when a newer save exists:
 * the revision to overwrite on purpose, and when it was saved (ISO 8601), so
 * the member can tell the two versions apart.
 */
export type DraftConflictResult = {
  error: 'draftConflict';
  currentRevision: number;
  currentUpdatedAt: string;
};
