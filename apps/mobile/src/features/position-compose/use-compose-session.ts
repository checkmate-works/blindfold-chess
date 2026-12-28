import { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, AppState } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { asyncStorageAdapter } from "../../lib/persistent-settings/async-storage-adapter";
import { createComposeSession, type ComposeState } from "./compose-session";
import {
  createDraft,
  deleteDraft,
  fetchDraft,
  publishDraft,
  saveDraft,
} from "./drafts-api";

/**
 * The app's one compose session, on the real API and device storage, and the
 * hooks its screens read it with. The rules are in `compose-session.ts`.
 *
 * Content the server did not take stays on the device, in the entry shared
 * with the web's rules (`@blindfold-chess/features/position-draft`), through
 * AsyncStorage: opened again, a draft is sent on top of the revision it was
 * edited from, and a server that has moved on since answers with a conflict.
 *
 * The same entry is written the moment the app leaves the foreground, before
 * the save is tried. The system may end an app in the background without
 * telling it, and what was still waiting for its automatic save would be gone
 * with the memory. `inactive` counts too, since on iOS it is the first sign
 * of leaving, and swiping the app away from there never reaches `background`.
 */
export const composeSession = createComposeSession({
  fetchDraft,
  createDraft,
  saveDraft,
  deleteDraft,
  publishDraft,
  storage: asyncStorageAdapter,
  now: Date.now,
});

AppState.addEventListener("change", (status) => {
  if (status === "background" || status === "inactive") {
    composeSession.persistNow();
  }
});

/** Calls `listener` whenever a draft was created, saved, deleted or published. */
export const onDraftsChanged = composeSession.onDraftsChanged;

/** The puzzle being edited, or `null` when there is none. */
export function useComposeSession(): ComposeState | null {
  return useSyncExternalStore(
    composeSession.subscribe,
    composeSession.getState,
  );
}

/**
 * {@link useComposeSession} for the steps after the first, which have nothing
 * to show without a puzzle: reached with none (a link, a reload), they give
 * way to the position step, where one is started.
 *
 * A session that ends under a mounted step sends nobody anywhere. It ended
 * because the puzzle was published, deleted or left, and whoever did that is
 * already closing these screens; a redirect would compete with it.
 */
export function useRequireComposeSession(): ComposeState | null {
  const router = useRouter();
  const state = useComposeSession();
  const [missing] = useState(state === null);
  useEffect(() => {
    if (missing) router.replace("/practice/puzzle/compose/position");
  }, [missing, router]);
  return state;
}

/** The conflict last asked about: every mounted step sees the same one. */
let askedAbout: ComposeState["conflict"] = null;

/**
 * Asks which version to keep when the draft was changed on another device.
 * Every step calls it; the question is put once per conflict, although the
 * steps under the visible one stay mounted.
 *
 * It is an alert without a way to put it off, because one of the two versions
 * is lost for good either way and nothing is saved until the author has
 * chosen. Laying the two side by side in a sheet was judged too much for a
 * first version. When this app cannot read the server's version there is
 * nothing to show in its place, so keeping this one is the only button.
 */
export function useComposeConflictAlert(): void {
  const { t, i18n } = useTranslation();
  const conflict = useComposeSession()?.conflict ?? null;
  useEffect(() => {
    if (conflict === null || conflict === askedAbout) return;
    askedAbout = conflict;
    const savedAt = new Date(conflict.serverUpdatedAt).toLocaleString(
      i18n.language,
    );
    const keepMine = {
      text: t("positionCompose.conflict.keepMine"),
      onPress: () => void composeSession.keepMine(),
    };
    const useServer = {
      text: t("positionCompose.conflict.useServer"),
      onPress: () => composeSession.useServer(),
    };
    Alert.alert(
      t("positionCompose.conflict.title"),
      conflict.serverReadable
        ? t("positionCompose.conflict.message", { savedAt })
        : t("positionCompose.conflict.messageUnreadable", { savedAt }),
      conflict.serverReadable ? [keepMine, useServer] : [keepMine],
      { cancelable: false },
    );
  }, [conflict, i18n.language, t]);
}
