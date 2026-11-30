import { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { ONBOARDING_WELCOME_PARAM } from "../onboarding-routes";

/**
 * Whether the tab was just opened by the onboarding chat and should show
 * the mentor's word about it (`OnboardingWelcome`), and how to put it away.
 *
 * @description
 * The chat opens the tab with `?onboarding=welcome` (`tabHrefFor`). The
 * param is cleared as soon as it is read: a tab screen stays mounted after
 * it is left, so a param left in place would read the same on every later
 * visit and could not be told from a fresh handoff (a replay of the chat
 * from settings).
 *
 * The welcome belongs to that one visit. Leaving the tab, or opening
 * anything over it, takes it away for good, the same as its button: by then
 * the player has either picked something or gone elsewhere, and finding the
 * greeting again later would describe a choice no longer in front of them.
 */
export function useOnboardingWelcome(): {
  shown: boolean;
  dismiss: () => void;
} {
  const router = useRouter();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (onboarding !== ONBOARDING_WELCOME_PARAM) return;
    setShown(true);
    router.setParams({ onboarding: undefined });
  }, [onboarding, router]);
  useFocusEffect(useCallback(() => () => setShown(false), []));
  const dismiss = useCallback(() => setShown(false), []);
  return { shown, dismiss };
}
