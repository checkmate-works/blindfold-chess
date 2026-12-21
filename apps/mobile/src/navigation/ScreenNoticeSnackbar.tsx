import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Snackbar } from "../components/Snackbar";
import {
  restoreSavedGame,
  restoreSavedGames,
} from "../features/game-history/game-history";
import {
  getScreenNotice,
  postScreenNotice,
  subscribeScreenNotice,
  takeScreenNotice,
  type ScreenNotice,
} from "./screen-notice";

/**
 * Shows the notice another screen (or a row on this one) posted to
 * `screen-notice.ts`: "Game saved" with Resume, "Session quit", "Training
 * ended", a saved game or several deleted (with Undo) or not, signed out, the account
 * deleted, a game published, its published text saved or withdrawn.
 *
 * Rendered by every screen an action can land on: each practice and AI-game
 * setup (`PracticeSetupScreen` draws it), the play tab, the saved games and
 * a saved game's page, and settings (where signing out stays and deleting the account lands).
 *
 * Only the focused screen takes the notice, so while the session modal is
 * still up nothing below it does, and of two screens mounted under one
 * another (the play tab under the setup screen) only the top one shows it.
 * Leaving the screen takes the snackbar away with it.
 *
 * Render it as the last child of the screen's outermost view, or of the
 * area above a `BottomBar` (see `Snackbar`).
 */
export function ScreenNoticeSnackbar() {
  const { t } = useTranslation();
  const router = useRouter();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const pending = useSyncExternalStore(subscribeScreenNotice, getScreenNotice);
  const [shown, setShown] = useState<ScreenNotice | null>(null);

  useEffect(() => {
    if (!focused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setShown(null);
      return;
    }
    if (!pending) return;
    const notice = takeScreenNotice();
    if (notice) setShown(notice);
  }, [focused, pending]);

  if (!shown) return null;
  const key = `${shown.kind}:${shown.postedAt}`;
  const onDismiss = () => setShown(null);

  if (shown.kind === "gameSaved") {
    const { gameId } = shown;
    return (
      <Snackbar
        key={key}
        message={t("gameHistory.savedNotice")}
        actionLabel={t("gameHistory.resumeShort")}
        onAction={() =>
          router.push({
            pathname: "/play/ai-game/session",
            params: { resume: gameId },
          })
        }
        onDismiss={onDismiss}
      />
    );
  }

  if (shown.kind === "gameDeleted") {
    const { game } = shown;
    return (
      <Snackbar
        key={key}
        message={t("gameHistory.deletedNotice")}
        actionLabel={t("gameHistory.undo")}
        onAction={() => {
          // The lists re-read on every write, so the row comes back by
          // itself; only a failed write needs a word.
          void restoreSavedGame(game).catch(() =>
            postScreenNotice({ kind: "gameRestoreFailed" }),
          );
        }}
        onDismiss={onDismiss}
      />
    );
  }

  if (shown.kind === "gamesDeleted") {
    const { games } = shown;
    return (
      <Snackbar
        key={key}
        message={t("gameHistory.deletedManyNotice", { count: games.length })}
        actionLabel={t("gameHistory.undo")}
        onAction={() => {
          void restoreSavedGames(games).catch(() =>
            postScreenNotice({ kind: "gameRestoreFailed" }),
          );
        }}
        onDismiss={onDismiss}
      />
    );
  }

  return (
    <Snackbar key={key} message={messageFor(shown, t)} onDismiss={onDismiss} />
  );
}

function messageFor(
  notice: Exclude<
    ScreenNotice,
    { kind: "gameSaved" | "gameDeleted" | "gamesDeleted" }
  >,
  t: (key: string) => string,
): string {
  switch (notice.kind) {
    case "gameSaveFailed":
      return t("gameHistory.saveFailedNotice");
    case "gameDeleteFailed":
      return t("gameHistory.deleteFailedNotice");
    case "gameRestoreFailed":
      return t("gameHistory.restoreFailedNotice");
    case "sessionQuit":
      return notice.recorded
        ? t("common.sessionQuitNotice")
        : t("common.sessionQuitNoticeUnrecorded");
    case "trainingEnded":
      return t("common.trainingEndedNotice");
    case "signedOut":
      return t("settings.account.signedOutNotice");
    case "accountDeleted":
      return t("deleteAccount.deletedNotice");
    case "accountSignedOut":
      return t("deleteAccount.signedOutNotice");
    case "gamePublished":
      return t("sharedGames.publish.publishedNotice");
    case "sharedGameUpdated":
      return t("sharedGames.publish.updatedNotice");
    case "sharedGameWithdrawn":
      return t("sharedGames.publish.withdrawnNotice");
    case "sharedGameWithdrawFailed":
      return t("sharedGames.publish.withdrawFailedNotice");
  }
}
