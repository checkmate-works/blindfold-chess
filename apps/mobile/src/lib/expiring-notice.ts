import { createListeners } from "./listeners";

/** A notice as the store holds it: what was posted, and when. */
export type PostedNotice<T> = T & {
  /** When it was posted (`Date.now()`). */
  readonly postedAt: number;
};

/**
 * A module-level store holding at most one notice for a screen to take.
 *
 * The side that acts posts a notice and goes away (a sheet closes, a modal is
 * popped); the screen left in view takes it and shows it. The two never meet,
 * so the notice waits here in between. A notice is taken once, so two screens
 * mounted under one another never both show it, and one that nobody takes
 * within `claimWindowMs` is stale: it is dropped rather than shown later, on
 * a screen where it would describe nothing the player just did.
 */
export type ExpiringNoticeStore<T> = {
  /** Posts `notice`, replacing any notice not yet taken. */
  readonly post: (notice: T, now?: number) => void;
  /** The notice waiting to be taken, if any. */
  readonly get: () => PostedNotice<T> | null;
  /**
   * Takes the waiting notice off the store and returns it if it is still
   * fresh, or drops it and returns null if it is stale.
   */
  readonly take: (now?: number) => PostedNotice<T> | null;
  /** For `useSyncExternalStore`. */
  readonly subscribe: (listener: () => void) => () => void;
};

export function createExpiringNotice<T extends object>(
  claimWindowMs: number,
): ExpiringNoticeStore<T> {
  let current: PostedNotice<T> | null = null;
  const listeners = createListeners();
  return {
    post(notice, now = Date.now()) {
      current = { ...notice, postedAt: now };
      listeners.notify();
    },
    get() {
      return current;
    },
    take(now = Date.now()) {
      const notice = current;
      if (!notice) return null;
      current = null;
      listeners.notify();
      if (now - notice.postedAt > claimWindowMs) return null;
      return notice;
    },
    subscribe: listeners.subscribe,
  };
}
