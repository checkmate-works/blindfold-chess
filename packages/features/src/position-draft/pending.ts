import type { PersistentStorage } from "../common/persistent-storage";
import { isPlainObject } from "../common/utils";

import { POSITION_DRAFT_UNANSWERED_MAX } from "./limits";
import { readPositionDraftPayload } from "./payload";
import {
  isPositionDraftKind,
  type PendingPositionDraft,
  type PositionDraftKind,
} from "./types";

/**
 * The device-local fallback for draft content the server did not take.
 *
 * When saving a draft fails — offline, a network error, rate limiting — the
 * editor writes what the user typed here, through the `PersistentStorage`
 * port (localStorage on web, AsyncStorage on mobile), so the work survives a
 * closed tab or a killed app. A successful save clears the entry. The next
 * time the draft is opened, the entry is compared with the server's copy
 * (`resolveInitialPositionDraft`): when it was edited on top of the revision
 * the server still has, it is simply sent again; when the server has moved
 * on, the first save is a conflict and the user chooses which version to keep.
 *
 * The server having moved on is not always another device's doing: a save can
 * be stored and its answer lost. The entry therefore names what was sent
 * without an answer (`unansweredKeys`), so that this is still known after the
 * app was closed, and the author is not asked to choose between two states of
 * their own work.
 *
 * One entry per draft, keyed by its id; a draft not yet created on the server
 * has one slot per kind. The answer to a create can be lost like that to a
 * save, so that entry names the id the draft was sent under (`newDraftId`).
 */
const KEY_PREFIX = "blindfold_chess_position_draft_pending_";

/** `keys` with `key` as the latest save sent, without the oldest beyond the limit. */
export function addUnansweredKey(
  keys: readonly string[],
  key: string,
): string[] {
  return [...keys.filter((known) => known !== key), key].slice(
    -POSITION_DRAFT_UNANSWERED_MAX,
  );
}

/** The storage key of the pending entry for a draft. */
export function pendingPositionDraftKey(
  kind: PositionDraftKind,
  draftId: string | null,
): string {
  return draftId === null
    ? `${KEY_PREFIX}new_${kind}`
    : `${KEY_PREFIX}${draftId}`;
}

/**
 * Reads the pending entry for a draft, or `null` when there is none. An
 * empty string is "none": the port has no delete, so clearing writes `""`.
 *
 * A value that does not parse — malformed, for another draft or kind, or with
 * a payload this build cannot read (a newer app version wrote it) — also
 * reads as `null`, and is left in place rather than overwritten here: it may
 * still be the only copy of someone's work, readable by the build that wrote
 * it. It is replaced only when this build has content of its own to keep.
 *
 * Errors from the storage adapter propagate; the port's contract is to return
 * `null` for a missing key, not to throw.
 */
export async function readPendingPositionDraft(
  storage: PersistentStorage,
  kind: PositionDraftKind,
  draftId: string | null,
): Promise<PendingPositionDraft | null> {
  const stored = await storage.get(pendingPositionDraftKey(kind, draftId));
  if (stored === null || stored === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed) || parsed.v !== 1) return null;
  if (!isPositionDraftKind(parsed.kind) || parsed.kind !== kind) return null;
  if (parsed.draftId !== draftId) return null;
  const baseRevision = parsed.baseRevision;
  if (
    baseRevision !== null &&
    (typeof baseRevision !== "number" || !Number.isInteger(baseRevision))
  ) {
    return null;
  }
  if (typeof parsed.savedAt !== "string") return null;
  const read = readPositionDraftPayload(kind, parsed.payload);
  if (read.status !== "ok") return null;
  const unansweredKeys = Array.isArray(parsed.unansweredKeys)
    ? parsed.unansweredKeys.filter((key) => typeof key === "string")
    : [];
  return {
    v: 1,
    kind,
    draftId,
    ...(draftId === null &&
      typeof parsed.newDraftId === "string" && {
        newDraftId: parsed.newDraftId,
      }),
    baseRevision,
    payload: read.payload,
    ...(unansweredKeys.length > 0 && { unansweredKeys }),
    savedAt: parsed.savedAt,
  };
}

/** Keeps `entry` on the device, replacing any entry for the same draft. */
export async function writePendingPositionDraft(
  storage: PersistentStorage,
  entry: PendingPositionDraft,
): Promise<void> {
  await storage.set(
    pendingPositionDraftKey(entry.kind, entry.draftId),
    JSON.stringify(entry),
  );
}

/**
 * Forgets the pending entry for a draft, after the server has taken its
 * content. Writes an empty string because `PersistentStorage` has no delete.
 */
export async function clearPendingPositionDraft(
  storage: PersistentStorage,
  kind: PositionDraftKind,
  draftId: string | null,
): Promise<void> {
  await storage.set(pendingPositionDraftKey(kind, draftId), "");
}
