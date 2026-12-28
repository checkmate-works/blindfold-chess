import type { PositionDraftKind } from '@blindfold-chess/features/position-draft';

/**
 * The kinds of draft this tab has saved, deleted or published since a problem
 * list last read them.
 *
 * The browser's back button brings a list back as it was, from the router's
 * cache and without asking the server, so its create button would still offer
 * the drafts from before: none right after the first one is saved, or one that
 * is already published. The list reads this mark on coming back and refreshes
 * itself (`RefreshOnDraftChange`). It lives in memory only: a full page load
 * reads the drafts anew and has nothing to catch up with.
 */
const changedKinds = new Set<PositionDraftKind>();

export function markDraftsChanged(kind: PositionDraftKind): void {
  changedKinds.add(kind);
}

/** Whether drafts of `kind` changed; the mark is gone afterwards. */
export function takeDraftsChanged(kind: PositionDraftKind): boolean {
  return changedKinds.delete(kind);
}
