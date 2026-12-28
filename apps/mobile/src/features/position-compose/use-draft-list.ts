import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  clearPendingPositionDraft,
  type PositionDraftSummary,
} from "@blindfold-chess/features/position-draft";

import { asyncStorageAdapter } from "../../lib/persistent-settings/async-storage-adapter";
import { fetchDrafts } from "./drafts-api";
import { onDraftsChanged } from "./use-compose-session";

export type DraftList = {
  readonly drafts: readonly PositionDraftSummary[];
  /** How many drafts of either kind one member may keep. */
  readonly limit: number;
};

/**
 * The member's drafts of both kinds, read on every focus and, while the
 * screen has it, whenever a draft changes: leaving the composer saves in the
 * background, so its last save can land after this list was read. The
 * changes are not followed from under another screen, where each automatic
 * save would read a list nobody sees; the next focus reads it.
 *
 * Only the latest read's answer is used, so one begun before a deletion
 * cannot bring the row back.
 */
export function useDraftList(enabled: boolean) {
  const [list, setList] = useState<DraftList | "failed" | null>(null);
  const reads = useRef(0);

  const reload = useCallback(async () => {
    const read = ++reads.current;
    const answer = await fetchDrafts();
    if (read !== reads.current) return;
    setList((shown) => {
      if (!("error" in answer)) return answer;
      return shown === null ? "failed" : shown;
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      void reload();
      return onDraftsChanged(() => void reload());
    }, [enabled, reload]),
  );

  /** Takes a deleted draft off the list, and its unsent copy off the device. */
  const remove = useCallback(
    ({ id, kind }: PositionDraftSummary) => {
      setList((shown) =>
        shown === null || shown === "failed"
          ? shown
          : { ...shown, drafts: shown.drafts.filter((d) => d.id !== id) },
      );
      // A copy that cannot be cleared is never opened again: its draft is gone.
      void clearPendingPositionDraft(asyncStorageAdapter, kind, id).catch(
        () => undefined,
      );
      void reload();
    },
    [reload],
  );

  return { list, reload, remove };
}
