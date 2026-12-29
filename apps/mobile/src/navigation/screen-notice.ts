import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import type { SavedGame } from "../features/game-history/game-history";
import {
  createExpiringNotice,
  type PostedNotice,
} from "../lib/expiring-notice";

/**
 * A one-line notice handed from the screen that just went away (or the row
 * that just acted) to the screen the player is looking at, which shows it as
 * a snackbar (`ScreenNoticeSnackbar`).
 *
 * @description
 * Several actions end by leaving: quitting a timed session or ending a
 * training run closes the session modal, deleting a saved game from its page
 * goes back to the list, deleting the account goes back to settings, and
 * closing an unfinished AI game pops the session. Without a word on the way
 * out the player is left to guess what happened — was the run thrown away,
 * was the game kept? The leaving side posts a
 * notice here, and whichever screen is underneath shows it, the way a mail
 * app says "Draft saved" when its compose screen is closed.
 *
 * The two sides never meet (one is a modal popped off the root stack, the
 * other may be a tab, a setup screen or the history), so the notice goes
 * through this module-level store rather than through route params. An
 * action that stays on its screen (deleting a game from a list row) posts
 * here too, so every notice is drawn by the same snackbar.
 *
 * A notice is taken by the first focused screen that shows it, so two
 * screens mounted under one another never both show it. One that nobody
 * takes within {@link NOTICE_CLAIM_WINDOW_MS} is stale: the player landed
 * somewhere with no snackbar (the home tab) and a message turning up later, on another screen, would
 * describe nothing they just did. The window is a backstop, not a fix: it
 * is long enough to tap another tab, where the notice would still show, so
 * a session that posts a notice should close onto a screen that draws it.
 */

export type ScreenNoticeKind =
  /** An unfinished AI game was closed and its last write succeeded. */
  | { readonly kind: "gameSaved"; readonly gameId: string }
  /** An unfinished AI game was closed but its last write failed. */
  | { readonly kind: "gameSaveFailed" }
  /**
   * A saved game was deleted. It carries the game, so the snackbar's Undo
   * can write it back: a swipe deletes without asking, and a game in
   * progress could not be played again once gone.
   */
  | { readonly kind: "gameDeleted"; readonly game: SavedGame }
  /**
   * Several saved games were deleted together from the saved games' select
   * mode. It carries all of them, and the snackbar's one Undo writes them
   * all back: the deletion does not ask first, since the app asks only
   * before what Undo cannot take back. (The web's bulk delete asks, because
   * there it is final.)
   */
  | { readonly kind: "gamesDeleted"; readonly games: readonly SavedGame[] }
  /** Deleting one saved game, or several together, failed: none is gone. */
  | { readonly kind: "gameDeleteFailed" }
  /** Undo on "Game deleted", one or several, could not write them back. */
  | { readonly kind: "gameRestoreFailed" }
  /**
   * A session that asks before leaving (a timed run) was quit. `recorded`
   * says whether finishing it would have been recorded, so the line names
   * the lost record only when there was one to lose.
   */
  | { readonly kind: "sessionQuit"; readonly recorded: boolean }
  /** A training run was ended with its End button. */
  | { readonly kind: "trainingEnded" }
  /**
   * The player signed out from settings' account section. Settings stays
   * where it is (the app works signed out, so there is nowhere the player
   * must be sent); the section's rows flip to "Sign in", and this notice
   * says the change was the sign-out they confirmed.
   */
  | { readonly kind: "signedOut" }
  /** The account was deleted from its screen, which closed onto settings. */
  | { readonly kind: "accountDeleted" }
  /**
   * Deleting the account was refused as signed out, so the screen signed
   * out locally and closed onto settings: the account is most likely gone.
   */
  | { readonly kind: "accountSignedOut" }
  /**
   * A saved game was published from the publish form, which closed onto the
   * screen it was opened from. The line says the game is not yet visible to
   * others: the server checks its text first, which takes up to about ten
   * minutes, and a player who looks for it at once would think it failed.
   */
  | { readonly kind: "gamePublished" }
  /** A published game's title and description were changed from the form. */
  | { readonly kind: "sharedGameUpdated" }
  /** A published game was withdrawn (after its confirmation). */
  | { readonly kind: "sharedGameWithdrawn" }
  | { readonly kind: "sharedGameWithdrawFailed" }
  /**
   * A chunk was created, saved, settled or deleted, or an edit request on
   * one was sent: its form or page closed onto the page or list under it.
   */
  | { readonly kind: "chunkCreated" }
  | { readonly kind: "chunkSaved" }
  | { readonly kind: "chunkPublished" }
  | { readonly kind: "chunkDeleted" }
  | { readonly kind: "chunkEditRequestSent" }
  /**
   * Patterns were suggested for another member's problem: the form closed
   * onto the problem's page. The line says the author sees it only after
   * the check, so that the sender does not expect an answer at once.
   */
  | { readonly kind: "problemEditRequestSent" }
  /** The viewer deleted their own post under a topic (after its confirmation). */
  | { readonly kind: "topicPostDeleted" }
  /**
   * The player left the screens that write a problem, and what they had
   * written stays as a draft. Those screens have no save button: a draft is
   * created by itself a few seconds after there is something to keep, and
   * saved by itself from then on, because an unsaved form would be lost when
   * the phone ends the app in the background. Leaving therefore asks
   * nothing either (nothing is lost, so there is nothing to confirm), and
   * this line, on the screen the player lands on, is what tells them the
   * work was kept. Not posted when they left with nothing written: no draft
   * was made then.
   */
  | { readonly kind: "positionDraftSaved" }
  /**
   * A draft of a problem was deleted. The line carries no Undo: the server
   * deletes the draft for good and keeps nothing to bring back.
   */
  | { readonly kind: "positionDraftDeleted" }
  /**
   * A problem was published from the last of the screens that write one.
   * They are all taken off the stack and the problem's own page takes their
   * place, so that Back does not return to an emptied form; the line, on
   * that page, says that what they are looking at is now published.
   */
  | { readonly kind: "positionPublished"; readonly as: PositionDraftKind }
  /**
   * The changes to a published problem were saved. The screens that write a
   * problem close onto the problem's page they were opened from, which reads
   * the problem again; the line says that what it shows is the new version.
   */
  | { readonly kind: "positionUpdated"; readonly as: PositionDraftKind }
  /**
   * The player deleted a problem of their own from its page, which closed
   * onto the screen under it. The line carries no Undo: the deletion was
   * confirmed first, and although the server only marks the problem as
   * deleted, it has no call for the app to bring one back.
   */
  | { readonly kind: "positionDeleted"; readonly as: PositionDraftKind };

export type ScreenNotice = PostedNotice<ScreenNoticeKind>;

/**
 * How long a posted notice waits for a screen to take it. Long enough to
 * outlast the modal's dismissal, short enough that it never surfaces after
 * the player has moved on.
 */
export const NOTICE_CLAIM_WINDOW_MS = 3000;

const store = createExpiringNotice<ScreenNoticeKind>(NOTICE_CLAIM_WINDOW_MS);

/** Posts `notice`, replacing any notice not yet taken. */
export const postScreenNotice = store.post;

/** The notice waiting to be taken, if any. */
export const getScreenNotice = store.get;

/**
 * Takes the waiting notice off the store and returns it if it is still
 * fresh, or drops it and returns null if it is stale.
 */
export const takeScreenNotice = store.take;

/** For `useSyncExternalStore`. */
export const subscribeScreenNotice = store.subscribe;
