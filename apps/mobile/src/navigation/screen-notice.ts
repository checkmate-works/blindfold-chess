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
 * somewhere with no snackbar (the home tab, after a training run onboarding
 * opened over it) and a message turning up later, on another screen, would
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
/** The notice last handed to a snackbar, in case its screen is covered. */
let lastTaken: ScreenNotice | null = null;
/** Set between `coverScreenNotice` and `uncoverScreenNotice`. */
let covering = false;
/** The notice `coverScreenNotice` took back, for `uncoverScreenNotice`. */
let covered: ScreenNotice | null = null;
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
  lastTaken = notice;
  return notice;
}

/**
 * Called by a screen that shows notices just before it opens something
 * over itself unasked (the play tab, opening the account offer when
 * onboarding's first game closes onto it). Pair it with
 * {@link uncoverScreenNotice} when that screen is focused again.
 *
 * @description
 * Losing focus takes a screen's snackbar away, and a notice still waiting
 * goes stale while the other screen is up. For a screen the player opened
 * that is right: the message is about something they have moved on from.
 * But here the app itself covers the screen a moment after the session
 * closed onto it, so "Game saved" was cut off before it could be read and
 * the player came back to a list with nothing said about the game they had
 * just left. Between the two calls the notice is held: the one waiting, or
 * the one a snackbar took within the claim window (the cover follows the
 * landing by a storage read, so the snackbar may already have it), and one
 * posted while covered, when the session's last write settles late.
 */
export function coverScreenNotice(now = Date.now()): void {
  covering = true;
  const recent =
    current ??
    (lastTaken && now - lastTaken.postedAt <= NOTICE_CLAIM_WINDOW_MS
      ? lastTaken
      : null);
  covered = recent;
  lastTaken = null;
  if (current) {
    current = null;
    emit();
  }
}

/**
 * Posts the held notice again, as if it had just been posted, so the
 * screen that is back in focus shows it for its full time. Does nothing
 * unless {@link coverScreenNotice} was called since the last uncover.
 *
 * `dropRunEnd` is for a cover the player did something lasting behind:
 * the account offer they went on from to register. "Training ended" is
 * about the moment the session closed. Behind an offer answered with
 * "Later" it is still about what the player just did; behind a whole
 * registration it turned up minutes later, right after the screen that
 * said the account was ready, and read as that screen's result. A held
 * run-end notice is then dropped. One about a saved game is still posted:
 * its Resume leads to the game however long ago it was closed, and a
 * failed save is news the player has not had.
 */
export function uncoverScreenNotice({
  dropRunEnd = false,
  now = Date.now(),
}: { dropRunEnd?: boolean; now?: number } = {}): void {
  if (!covering) return;
  covering = false;
  const notice = current ?? covered;
  covered = null;
  if (!notice) return;
  if (dropRunEnd && isRunEndNotice(notice)) {
    if (current) {
      current = null;
      emit();
    }
    return;
  }
  postScreenNotice(notice, now);
}

/**
 * Whether `notice` only says how a run ended ("Training ended", "Session
 * quit"), with nothing on it to act on.
 */
function isRunEndNotice(notice: ScreenNotice): boolean {
  return notice.kind === "trainingEnded" || notice.kind === "sessionQuit";
}

/** For `useSyncExternalStore`. */
export function subscribeScreenNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
