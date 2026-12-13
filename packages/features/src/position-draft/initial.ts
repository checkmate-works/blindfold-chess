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
 *   Local content of a draft that did not exist on the server yet has no
 *   base revision and is saved on top of the server's current one.
 */
export function resolveInitialPositionDraft(
  server: { revision: number; payload: PositionDraftPayload },
  local: {
    baseRevision: number | null;
    payload: PositionDraftPayload;
  } | null,
): { payload: PositionDraftPayload; revision: number; saveOnMount: boolean } {
  if (
    local === null ||
    positionDraftPayloadKey(local.payload) ===
      positionDraftPayloadKey(server.payload)
  ) {
    return {
      payload: server.payload,
      revision: server.revision,
      saveOnMount: false,
    };
  }
  return {
    payload: local.payload,
    revision: local.baseRevision ?? server.revision,
    saveOnMount: true,
  };
}
