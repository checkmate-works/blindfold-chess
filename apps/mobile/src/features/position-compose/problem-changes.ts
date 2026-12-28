import { useSyncExternalStore } from "react";

import { createListeners } from "../../lib/listeners";

/**
 * Which published problems were changed from this app since it started, and
 * how often: what tells a problem's page to read the problem again.
 *
 * An edit is saved on the composer's screens, which then go away and leave
 * the problem's page, mounted under them all along, showing the content from
 * before. That page reads its problem only when the key of its read changes,
 * so it puts {@link useProblemRevision} in the key. Reading again at every
 * focus would show the change as well, but would also fetch each time the
 * reader comes back from the comments, where nothing has changed.
 *
 * Puzzles and position-memory problems share one id space, so the id alone
 * names the problem.
 */
const revisions = new Map<string, number>();
const listeners = createListeners();

/** Says that the problem's published content was changed. */
export function markProblemChanged(positionId: string): void {
  revisions.set(positionId, (revisions.get(positionId) ?? 0) + 1);
  listeners.notify();
}

/** How often the problem was changed since the app started; 0 at first. */
export function useProblemRevision(positionId: string): number {
  return useSyncExternalStore(
    listeners.subscribe,
    () => revisions.get(positionId) ?? 0,
  );
}
