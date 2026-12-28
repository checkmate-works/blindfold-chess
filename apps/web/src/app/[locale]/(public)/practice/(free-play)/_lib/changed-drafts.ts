import type { PositionDraftKind } from '@blindfold-chess/features/position-draft';

/** Who reads drafts: a problem list, those of its kind; the list of drafts, `'any'`. */
export type DraftsReader = PositionDraftKind | 'any';

/**
 * The readers that have not read again since this tab saved, deleted or
 * published a draft of theirs.
 *
 * The browser's back button brings a list back as it was, from the router's
 * cache and without asking the server, so its create button would still offer
 * the drafts from before: none right after the first one is saved, or one that
 * is already published. The list reads this mark on coming up and refreshes
 * itself (`RefreshOnDraftChange`). The same goes for a page that was read
 * while the save sent on leaving an editor was still under way. It lives in memory only: a full page load
 * reads the drafts anew and has nothing to catch up with.
 */
const outdatedReaders = new Set<DraftsReader>();

export function markDraftsChanged(kind: PositionDraftKind): void {
  outdatedReaders.add(kind);
  outdatedReaders.add('any');
}

/** Whether `reader` has drafts to read again; the mark is gone afterwards. */
export function takeDraftsChanged(reader: DraftsReader): boolean {
  return outdatedReaders.delete(reader);
}
