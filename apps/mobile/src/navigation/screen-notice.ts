import type { SavedGame } from "../features/game-history/game-history";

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
  | { readonly kind: "gameDeleteFailed" }
  /** Undo on "Game deleted" could not write the game back. */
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
  | { readonly kind: "accountSignedOut" };

export type ScreenNotice = ScreenNoticeKind & {
  /** When it was posted (`Date.now()`). */
  readonly postedAt: number;
};

/**
 * How long a posted notice waits for a screen to take it. Long enough to
 * outlast the modal's dismissal, short enough that it never surfaces after
 * the player has moved on.
 */
export const NOTICE_CLAIM_WINDOW_MS = 3000;

let current: ScreenNotice | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Posts `notice`, replacing any notice not yet taken. */
export function postScreenNotice(
  notice: ScreenNoticeKind,
  now = Date.now(),
): void {
  current = { ...notice, postedAt: now };
  emit();
}

/** The notice waiting to be taken, if any. */
export function getScreenNotice(): ScreenNotice | null {
  return current;
}

/**
 * Takes the waiting notice off the store and returns it if it is still
 * fresh, or drops it and returns null if it is stale.
 */
export function takeScreenNotice(now = Date.now()): ScreenNotice | null {
  const notice = current;
  if (!notice) return null;
  current = null;
  emit();
  if (now - notice.postedAt > NOTICE_CLAIM_WINDOW_MS) return null;
  return notice;
}

/** For `useSyncExternalStore`. */
export function subscribeScreenNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
