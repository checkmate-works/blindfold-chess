import { useSyncExternalStore } from "react";

import { fetchAccount, type MobileAccount } from "./account";
import {
  clearAccountSnapshot,
  readAccountSnapshot,
  saveAccountSnapshot,
} from "./account-snapshot";
import { reportSessionEvent } from "./session-events";
import { supabase } from "./supabase-client";
import { clearServerDojoSnapshot } from "../features/dojo/progress-sync";
import {
  clearPushRegistration,
  forgetPushRegistration,
} from "../features/streak/push-registration-store";
import { createListeners } from "../lib/listeners";

/**
 * - `unavailable` — the build has no backend; the app runs signed-out only.
 * - `loading` — the stored session is being read at launch.
 */
export type AuthStatus = "unavailable" | "loading" | "signedOut" | "signedIn";

export type AuthState = {
  status: AuthStatus;
  email: string | undefined;
  /**
   * The server's view of the account; undefined until loaded or on error.
   * At launch it is first the device's copy of the last answer
   * (`account-snapshot.ts`), until `/me` answers.
   */
  account: MobileAccount | undefined;
  /**
   * `account` is what `/me` answered in this run, for this user. False while
   * it is undefined or still the device's copy from an earlier launch.
   */
  accountConfirmed: boolean;
  /** The last account load failed (offline, server down). */
  accountError: boolean;
};

let state: AuthState = {
  status: supabase ? "loading" : "unavailable",
  email: undefined,
  account: undefined,
  accountConfirmed: false,
  accountError: false,
};
const listeners = createListeners();

function setState(patch: Partial<AuthState>) {
  state = { ...state, ...patch };
  listeners.notify();
}

let lastUserId: string | undefined;

/** The `/me` request in progress, and the user it was made for. */
let inFlight:
  | { userId: string | undefined; promise: Promise<MobileAccount | undefined> }
  | undefined;

/**
 * Whether the account on screen still waits for a good answer from `/me`:
 * signed in, and either nothing has answered in this run (no account yet, or
 * only the device's copy from an earlier launch) or the last request failed.
 *
 * Mypage and settings ask again on every focus while this holds
 * (`useAccountRecovery`). `account === undefined` alone is not enough: a
 * launch that was offline draws the device's copy and then fails, so the
 * account is present but stale — its Exp, level, rank and username are the
 * last launch's — and nothing else asks for the account again until the user
 * changes, so it would stay stale for the whole run.
 */
export function accountNeedsRefresh(s: AuthState): boolean {
  return s.status === "signedIn" && (!s.accountConfirmed || s.accountError);
}

/**
 * Re-reads the account from the server: after sign-in, a username change or
 * a recorded challenge, and again from mypage and settings on focus while
 * {@link accountNeedsRefresh} holds. That last caller is the recovery path
 * for a launch that was offline or got a 503 — without it the account would
 * stay missing (hiding the progress card and the way to set a username), or
 * stay the device's stale copy, until the next cold start.
 *
 * Calls made while a request for the same user is in progress share it
 * instead of sending another (sign-in and the auth listener both ask at
 * once; the settings tab asks on every focus). The shared answer can predate
 * a change made after it was sent; every caller that changes the account
 * calls this again afterwards, and the overlap only happens while a retry is
 * pending. A request made for a user who has since signed out or been
 * replaced is not shared and its answer is dropped, so one account never
 * shows under another.
 *
 * Must not be called from inside the Supabase auth listener: the request
 * reads the session, which waits on the lock supabase-js holds while the
 * listener runs.
 */
export function refreshAccount(): Promise<MobileAccount | undefined> {
  if (state.status !== "signedIn") return Promise.resolve(undefined);
  const userId = lastUserId;
  if (inFlight && inFlight.userId === userId) return inFlight.promise;
  const promise = fetchAccount()
    .then((result) => {
      if (lastUserId !== userId) return undefined;
      if ("error" in result) {
        setState({ accountError: true });
        return undefined;
      }
      setState({
        account: result,
        accountConfirmed: true,
        accountError: false,
      });
      void saveAccountSnapshot(result);
      return result;
    })
    .finally(() => {
      if (inFlight?.promise === promise) inFlight = undefined;
    });
  inFlight = { userId, promise };
  return promise;
}

/**
 * Applies a change the server has accepted (or is about to) to the account
 * on screen and to the device's copy, without waiting for `/me`. For a
 * setting the player flips in place, where a round trip before the switch
 * moves would read as lag. Does nothing while no account is loaded.
 */
export function patchAccount(patch: Partial<MobileAccount>): void {
  if (state.status !== "signedIn" || !state.account) return;
  const account = { ...state.account, ...patch };
  setState({ account });
  void saveAccountSnapshot(account);
}

/**
 * How long a sign-out waits for its report to the activity log. Long enough
 * for an ordinary round trip; on a dead connection the request itself would
 * hold the player on the screen for its 15-second timeout.
 */
const LOGOUT_REPORT_WAIT_MS = 3_000;

/**
 * Drops this device's session. `accountGone`: the account has just been
 * deleted, so there is no session to report a logout with and no member to
 * record it for.
 */
export async function signOut({ accountGone = false } = {}): Promise<void> {
  // First, while the session still authorises the request: this device
  // should stop getting the member's reminders once they have signed out.
  await forgetPushRegistration();
  if (!accountGone) {
    // Also while the session is valid: the report is refused without it.
    await Promise.race([
      reportSessionEvent("logout"),
      new Promise((resolve) => setTimeout(resolve, LOGOUT_REPORT_WAIT_MS)),
    ]);
  }
  await supabase?.auth.signOut({ scope: "local" });
}

supabase?.auth.onAuthStateChange((_event, session) => {
  const user = session?.user;
  if (!user) {
    lastUserId = undefined;
    void clearAccountSnapshot();
    void clearServerDojoSnapshot();
    // A session that ended without `signOut` (expired, revoked) left its
    // token on the server; the next account to register takes it over.
    void clearPushRegistration();
    setState({
      status: "signedOut",
      email: undefined,
      account: undefined,
      accountConfirmed: false,
      accountError: false,
    });
    return;
  }
  const changed = user.id !== lastUserId;
  lastUserId = user.id;
  setState({
    status: "signedIn",
    email: user.email,
    ...(changed
      ? { account: undefined, accountConfirmed: false, accountError: false }
      : {}),
  });
  if (!changed) return;
  // The last account this device saw for this user, drawn until `/me`
  // answers, so screens open on the player's own rank rather than a
  // guest's. An answer that arrived first is never replaced by it. It leaves
  // `accountConfirmed` false, so the screens that recover the account keep
  // asking until `/me` answers.
  void readAccountSnapshot(user.id).then((snapshot) => {
    if (snapshot && lastUserId === user.id && state.account === undefined) {
      setState({ account: snapshot });
    }
  });
  // Outside the callback: supabase-js holds a lock while it runs, and the
  // account request reads the session, which would wait on that lock.
  setTimeout(() => void refreshAccount(), 0);
});

/**
 * The signed-in state, shared by every screen. A module-level store rather
 * than a provider: the Supabase listener above lives as long as the app,
 * and non-React code (the challenge recorder) reads it too.
 */
export function useAuth(): AuthState {
  return useSyncExternalStore(listeners.subscribe, () => state);
}

export function getAuthState(): AuthState {
  return state;
}
