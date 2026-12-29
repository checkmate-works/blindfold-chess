import type { RefObject } from "react";
import { useRouter } from "expo-router";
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
import { COMPOSE_KINDS } from "../features/position-compose/compose-kinds";
import { useFocusedNotice } from "../lib/use-focused-notice";

const NOTICES = {
  subscribe: subscribeScreenNotice,
  get: getScreenNotice,
  take: takeScreenNotice,
};

/**
 * Shows the notice another screen (or a row on this one) posted to
 * `screen-notice.ts`: "Game saved" with Resume, "Session quit", "Training
 * ended", a saved game or several deleted (with Undo) or not, signed out, the account
 * deleted, a game published, its published text saved or withdrawn, a
 * problem's draft kept or deleted, a problem published, changed or deleted.
 *
 * Rendered by every screen an action can land on: each practice and AI-game
 * setup (`PracticeSetupScreen` draws it), the home, practice and play tabs,
 * the saved games and a saved game's page, a published game's page and the
 * screens it closes onto (the play tab, the player's published games, the
 * notifications), the puzzles and the position-memory problems, the player's
 * drafts and published problems of either kind (where leaving the composer
 * lands), a problem's page (`ProblemDetailScreen` draws it; publishing
 * one lands there), the chunk lists, a chunk's page and the composer's
 * chunk picker, which can open that page, the lists of topic posts
 * (`TopicPostOverlays` draws it) and a post's page, and settings (where
 * signing out stays and deleting the account lands).
 *
 * Only the focused screen takes the notice, so while the session modal is
 * still up nothing below it does, and of two screens mounted under one
 * another (the play tab under the setup screen) only the top one shows it.
 * Leaving the screen takes the snackbar away with it.
 *
 * A screen that draws this and also posts a notice as it goes away passes
 * `leaving`, a ref it sets to true before it navigates: expo-router only
 * queues `router.back()`, so the screen still has the focus when the notice
 * is posted, and would take it and be unmounted with it.
 *
 * Render it as the last child of the screen's outermost view, or of the
 * area above a `BottomBar` (see `Snackbar`).
 */
export function ScreenNoticeSnackbar({
  leaving,
}: {
  readonly leaving?: RefObject<boolean>;
} = {}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { shown, onDismiss } = useFocusedNotice(NOTICES, leaving);

  if (!shown) return null;
  const key = `${shown.kind}:${shown.postedAt}`;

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
    case "chunkCreated":
      return t("chunks.notices.created");
    case "chunkSaved":
      return t("chunks.notices.saved");
    case "chunkPublished":
      return t("chunks.notices.published");
    case "chunkDeleted":
      return t("chunks.notices.deleted");
    case "chunkEditRequestSent":
      return t("chunks.notices.editRequestSent");
    case "problemEditRequestSent":
      return t("problemEditRequests.notices.sent");
    case "topicPostDeleted":
      return t("topics.post.deletedNotice");
    case "positionDraftSaved":
      return t("positionCompose.notice.draftSaved");
    case "positionDraftDeleted":
      return t("positionCompose.notice.draftDeleted");
    case "positionPublished":
      // puzzleCompose.notice.published, memoryCompose.notice.published
      return t(`${COMPOSE_KINDS[notice.as].words}.notice.published`);
    case "positionUpdated":
      // puzzleCompose.notice.updated, memoryCompose.notice.updated
      return t(`${COMPOSE_KINDS[notice.as].words}.notice.updated`);
    case "positionDeleted":
      // puzzleCompose.notice.deleted, memoryCompose.notice.deleted
      return t(`${COMPOSE_KINDS[notice.as].words}.notice.deleted`);
  }
}
