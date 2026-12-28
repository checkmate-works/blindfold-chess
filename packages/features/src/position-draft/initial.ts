import { positionDraftPayloadKey } from "./payload";
import type { PositionDraftPayload } from "./types";

/**
 * Decides what the editor shows when a draft is opened, given the server's
 * copy and the content kept on the device after a failed save (`local`, or
 * `null` when there is none).
 *
 * - No local content, or local content equal to the server's: show the
 *   server's copy; nothing needs saving.
 * - Local content that differs: show it and save it right away
 *   (`saveOnMount`), on top of the revision it was edited from. When that
 *   revision is still the server's, the save simply goes through; when the
 *   server has moved on, the save is refused as a conflict and the user
 *   chooses which version to keep — local work is never dropped silently.
 *   A server copy that is one of this device's own saves, stored without the
 *   answer coming back (`unansweredKeys`), is nothing to choose against: the
 *   local content is a later state of it and is saved on top.
 *   Local content of a draft that did not exist on the server yet has no
 *   base revision and is saved on top of the server's current one.
 */
export function resolveInitialPositionDraft(
  server: { revision: number; payload: PositionDraftPayload },
  local: {
    baseRevision: number | null;
    payload: PositionDraftPayload;
    unansweredKeys?: readonly string[];
  } | null,
): { payload: PositionDraftPayload; revision: number; saveOnMount: boolean } {
  const serverKey = positionDraftPayloadKey(server.payload);
  if (local === null || positionDraftPayloadKey(local.payload) === serverKey) {
    return {
      payload: server.payload,
      revision: server.revision,
      saveOnMount: false,
    };
  }
  const baseRevision = local.baseRevision ?? server.revision;
  // `server` may be a copy older than the local base (a hand-off slot), whose
  // revision must not be taken for the current one.
  const ownSave =
    server.revision > baseRevision &&
    local.unansweredKeys?.includes(serverKey) === true;
  return {
    payload: local.payload,
    revision: ownSave ? server.revision : baseRevision,
    saveOnMount: true,
  };
}
