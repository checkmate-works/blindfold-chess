import { useCallback } from "react";
import { useNavigation } from "expo-router";

import { reportSessionEvent } from "../../auth/session-events";
import { refreshAccount } from "../../auth/use-auth";

/**
 * What every way of signing in does once Supabase has a session: report
 * the login for the activity log (without waiting for it), reload the
 * account, then send an account that has no username yet (a first sign-in,
 * the web's 仮登録) on to choose one — the web's 本登録 — and otherwise close
 * the `(account)` modal. Called from a screen inside that modal.
 */
export function useFinishSignIn(): () => Promise<void> {
  const navigation = useNavigation();
  return useCallback(async () => {
    void reportSessionEvent("login");
    const account = await refreshAccount();
    if (account && account.username === null) {
      // Username setup becomes the modal's only screen, so it gets the ×
      // rather than a back chevron (and edge swipe) into the welcome or
      // sign-in screen of an account that is now signed in. A `replace`
      // would swap only the top screen and leave those under it.
      //
      // The reset carries the account stack's current state with only its
      // routes swapped, and the router mints the new route's key. Expo
      // Router's routers no longer complete a partial state: a RESET without
      // `key`, `routeNames`, `routeKeySeq` and `stale: false` is ignored with
      // a warning. That left the code screen up after a successful sign-up,
      // and pressing Confirm again sent the spent code, which Supabase
      // rejects as wrong or expired.
      const state = navigation.getState();
      if (state) {
        navigation.reset({
          ...state,
          index: 0,
          routes: [{ name: "setup-username" }],
        } as unknown as Parameters<typeof navigation.reset>[0]);
      }
    } else {
      navigation.getParent()?.goBack();
    }
  }, [navigation]);
}
