import { useEffect } from "react";

import { useAuth } from "../../auth/use-auth";
import {
  armSignUpOffer,
  loadSignUpOfferHistory,
  type SignUpOfferSource,
} from "./sign-up-offer";

/**
 * Arms the account offer while the screen showing a run's end is mounted,
 * when `earned` (the run is one an account would have counted) and the
 * player is signed out; the session modal's ways out open it
 * (`sign-up-offer.ts`). A build without accounts (`unavailable`) never
 * arms it, and neither does a player who signs in from the result's own
 * sign-in row: the arming is dropped as the status changes.
 */
export function useArmSignUpOffer(
  source: SignUpOfferSource,
  earned: boolean,
): void {
  const { status } = useAuth();
  const eligible = earned && status === "signedOut";

  useEffect(() => {
    if (!eligible) return;
    let disarm: (() => void) | null = null;
    let cancelled = false;
    void loadSignUpOfferHistory().then((history) => {
      if (cancelled || !history) return;
      disarm = armSignUpOffer(source, history);
    });
    return () => {
      cancelled = true;
      disarm?.();
    };
  }, [eligible, source]);
}
