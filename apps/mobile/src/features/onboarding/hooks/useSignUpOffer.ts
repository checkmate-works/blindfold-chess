import { useCallback } from "react";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";

import { useAuth } from "../../../auth/use-auth";
import {
  coverScreenNotice,
  uncoverScreenNotice,
} from "../../../navigation/screen-notice";
import { hasSignUpOffer, takeSignUpOffer } from "../sign-up-offer";

/**
 * Opens the account offer (`/welcome`) after the first game or practice
 * onboarding started, once, for a signed-out player. It runs on the tabs
 * that session can close onto: the play tab for an AI game, practice for a
 * training run (`app/onboarding.tsx`). Whichever is focused first with the
 * flag set takes it.
 *
 * Onboarding ends by putting that tab underneath and the session modal on
 * top in the same tick, so the tab can be focused for a moment before the
 * session covers it. The check therefore runs only once the flag has been
 * read and only if the tab is still focused then; closing the session
 * focuses the tab again and the offer opens. A player who signed in
 * meanwhile, or a build without accounts, just drops the flag.
 *
 * `showsNotices` is for a tab that draws `ScreenNoticeSnackbar` (play and
 * practice). The offer opens a moment after the session closed onto the tab,
 * which is when the tab says "Game saved" for an unfinished first game;
 * covering the tab took that snackbar away for good. Such a tab holds the
 * notice while the offer is up and shows it once the offer is closed
 * (`coverScreenNotice`), so the order is the offer, then the list with
 * "Game saved" and Resume. Home draws no snackbar and holds nothing: a
 * notice held there would only be posted again for some other screen.
 *
 * A player who registered from the offer comes back signed in, and a held
 * "Training ended" is then dropped rather than shown: the last thing said
 * was that the account is ready (`app/(account)/registered.tsx`), and the
 * run ended a whole sign-up ago.
 */
export function useSignUpOffer({
  showsNotices = false,
}: { showsNotices?: boolean } = {}) {
  const router = useRouter();
  const navigation = useNavigation();
  const { status } = useAuth();

  useFocusEffect(
    useCallback(() => {
      // Back from the offer this tab opened: show what it covered. A no-op
      // on every other focus. The offer only opens signed out, so being
      // signed in here means the player registered from it.
      if (showsNotices) {
        uncoverScreenNotice({ dropRunEnd: status === "signedIn" });
      }
      if (status === "loading") return;
      let cancelled = false;
      void (async () => {
        if (!(await hasSignUpOffer())) return;
        if (cancelled || !navigation.isFocused()) return;
        await takeSignUpOffer();
        if (status !== "signedOut") return;
        if (showsNotices) coverScreenNotice();
        router.push("/welcome");
      })();
      return () => {
        cancelled = true;
      };
    }, [status, navigation, router, showsNotices]),
  );
}
