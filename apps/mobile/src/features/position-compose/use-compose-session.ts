import { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, AppState } from "react-native";
import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { asyncStorageAdapter } from "../../lib/persistent-settings/async-storage-adapter";
import { COMPOSE_KINDS } from "./compose-kinds";
import {
  createComposeSession,
  type ComposeSession,
  type ComposeState,
} from "./compose-session";
import {
  createDraft,
  deleteDraft,
  fetchDraft,
  publishDraft,
  saveDraft,
} from "./drafts-api";
import { combineSessions, createEditSession } from "./edit-session";
import { markProblemChanged } from "./problem-changes";
import { fetchProblemEditSource, updateProblem } from "./problem-edit-api";

const sessionOf = (kind: PositionDraftKind) =>
  combineSessions(
    createComposeSession(kind, {
      fetchDraft,
      createDraft,
      saveDraft,
      deleteDraft,
      publishDraft,
      storage: asyncStorageAdapter,
      now: Date.now,
      newId: () => Crypto.randomUUID(),
    }),
    createEditSession(kind, {
      fetchProblemEditSource,
      updateProblem,
      saved: markProblemChanged,
    }),
  );

/**
 * The app's compose sessions, one for each kind of problem, on the real API
 * and device storage, and the hooks their screens read them with. The rules
 * are in `compose-session.ts`, and in `edit-session.ts` for a published
 * problem.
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
 *
 * The changes to a published problem are not written then, nor at any other
 * time: they exist in memory until the author saves them, and are gone when
 * the system ends the app. `edit-session.ts` says why no copy is kept.
 */
export const composeSessions: Readonly<
  Record<PositionDraftKind, ComposeSession>
> = {
  puzzle: sessionOf("puzzle"),
  memory: sessionOf("memory"),
};
const allSessions = Object.values(composeSessions);

AppState.addEventListener("change", (status) => {
  if (status === "background" || status === "inactive") {
    for (const session of allSessions) session.persistNow();
  }
});

/**
 * Calls `listener` whenever a draft of either kind was created, saved,
 * deleted or published.
 */
export function onDraftsChanged(listener: () => void): () => void {
  const stops = allSessions.map((session) => session.onDraftsChanged(listener));
  return () => {
    for (const stop of stops) stop();
  };
}

/** The problem of `kind` being edited, or `null` when there is none. */
export function useComposeSession(
  kind: PositionDraftKind,
): ComposeState | null {
  const { subscribe, getState } = composeSessions[kind];
  return useSyncExternalStore(subscribe, getState);
}

/**
 * {@link useComposeSession} for the steps after the first, which have nothing
 * to show without a problem: reached with none (a link, a reload), they give
 * way to the position step, where one is started.
 *
 * A session that ends under a mounted step sends nobody anywhere. It ended
 * because the problem was published, deleted or left, and whoever did that is
 * already closing these screens; a redirect would compete with it.
 */
export function useRequireComposeSession(
  kind: PositionDraftKind,
): ComposeState | null {
  const router = useRouter();
  const state = useComposeSession(kind);
  const [missing] = useState(state === null);
  useEffect(() => {
    if (missing) {
      router.replace(`${COMPOSE_KINDS[kind].routes.compose}/position`);
    }
  }, [missing, router, kind]);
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
export function useComposeConflictAlert(kind: PositionDraftKind): void {
  const { t, i18n } = useTranslation();
  const conflict = useComposeSession(kind)?.conflict ?? null;
  useEffect(() => {
    if (conflict === null || conflict === askedAbout) return;
    const session = composeSessions[kind];
    askedAbout = conflict;
    const savedAt = new Date(conflict.serverUpdatedAt).toLocaleString(
      i18n.language,
    );
    const keepMine = {
      text: t("positionCompose.conflict.keepMine"),
      onPress: () => void session.keepMine(),
    };
    const useServer = {
      text: t("positionCompose.conflict.useServer"),
      onPress: () => session.useServer(),
    };
    Alert.alert(
      t("positionCompose.conflict.title"),
      conflict.serverReadable
        ? t("positionCompose.conflict.message", { savedAt })
        : t("positionCompose.conflict.messageUnreadable", { savedAt }),
      conflict.serverReadable ? [keepMine, useServer] : [keepMine],
      { cancelable: false },
    );
  }, [conflict, i18n.language, kind, t]);
}
