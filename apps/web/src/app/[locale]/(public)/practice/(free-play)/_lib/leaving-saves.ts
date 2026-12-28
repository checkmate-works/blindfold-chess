import {
  type PositionDraftKind,
  type PositionDraftPayload,
  readPendingPositionDraft,
} from '@blindfold-chess/features/position-draft';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';

/**
 * What this tab knows about drafts beyond the screen that edits them: the
 * saves still being sent after their editor was left, and the newest content
 * the server is known to hold. In memory only; a full page load reads
 * everything anew.
 */

/**
 * Leaving an editor sends its unsaved changes in the background. Until such a
 * save is through, the device's copy and the server show content halfway: a
 * new problem opened right away would be offered the one just left as unsaved
 * work, and a draft reopened at once would run into a conflict with its own
 * save. So whoever opens a draft waits here first.
 */
const leavingSaves = new Map<string, Promise<unknown>>();

const keyOf = (kind: PositionDraftKind, draftId: string | null) => `${kind}:${draftId ?? 'new'}`;

/** `draftId` as it was when the editor was left: `null` for work that was no draft yet. */
export function trackLeavingSave(
  kind: PositionDraftKind,
  draftId: string | null,
  save: Promise<unknown>
): void {
  const key = keyOf(kind, draftId);
  const tracked: Promise<unknown> = save
    .catch(() => {})
    .finally(() => {
      if (leavingSaves.get(key) === tracked) leavingSaves.delete(key);
    });
  leavingSaves.set(key, tracked);
}

export async function leavingSaveSettled(
  kind: PositionDraftKind,
  draftId: string | null
): Promise<void> {
  await leavingSaves.get(keyOf(kind, draftId));
}

/**
 * The content of a draft this device keeps because saving it failed, once a
 * save sent on leaving the draft is through. `null` when there is none, or it
 * cannot be read.
 */
export async function settledDeviceCopy(
  kind: PositionDraftKind,
  draftId: string
): Promise<{ baseRevision: number | null; payload: PositionDraftPayload } | null> {
  try {
    await leavingSaveSettled(kind, draftId);
    const pending = await readPendingPositionDraft(localStorageAdapter, kind, draftId);
    return pending && { baseRevision: pending.baseRevision, payload: pending.payload };
  } catch {
    return null;
  }
}

/** Every save still on its way, or `null` when there is none. */
export function allLeavingSaves(): Promise<unknown> | null {
  return leavingSaves.size === 0 ? null : Promise.all(leavingSaves.values());
}

type ServerCopy = { revision: number; payload: PositionDraftPayload };

const newestCopies = new Map<string, ServerCopy>();

/** For tests, which reuse draft ids. */
export function forgetServerCopies(): void {
  newestCopies.clear();
}

/** Remember what the server took, by draft id. */
export function rememberServerCopy(draftId: string, copy: ServerCopy): void {
  newestCopies.set(draftId, copy);
}

/**
 * The newer of `copy` and what this tab last saved to the draft. The browser's
 * back button brings a page back from the router's cache with the draft as it
 * was when the page was first rendered; editing on from that would show the
 * author an older version and conflict with their own later saves.
 */
export function newestServerCopy(draftId: string, copy: ServerCopy): ServerCopy {
  const known = newestCopies.get(draftId);
  return known !== undefined && known.revision > copy.revision ? known : copy;
}
