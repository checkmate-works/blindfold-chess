import { useEffect } from "react";
import { AppState } from "react-native";

import { useAuth } from "../../auth/use-auth";
import {
  configureForegroundNotifications,
  refreshPushRegistration,
} from "./reminder";

/**
 * Keeps this device's reminder registration current while the app runs: on
 * launch once `ready` (the language is loaded, which the registration
 * carries) and on every return to the foreground. `refreshPushRegistration`
 * decides whether anything is due; most calls do nothing.
 */
export function usePushRegistrationRefresh(ready: boolean): void {
  const auth = useAuth();
  const userId =
    ready && auth.status === "signedIn" ? auth.account?.userId : undefined;

  useEffect(() => {
    configureForegroundNotifications();
  }, []);

  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      // Retried on the next return to the app; nothing to tell the member.
      refreshPushRegistration(userId).catch(() => undefined);
    };
    refresh();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") refresh();
    });
    return () => subscription.remove();
  }, [userId]);
}
