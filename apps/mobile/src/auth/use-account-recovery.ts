import { useCallback } from "react";
import { useFocusEffect } from "expo-router";

import { accountNeedsRefresh, refreshAccount, useAuth } from "./use-auth";

/**
 * Asks `/me` again each time the screen comes into focus while the account
 * has not been answered in this run or its last request failed
 * (`accountNeedsRefresh`). Mypage and settings use it: they are where the
 * account is drawn in full, so a launch that was offline — the account
 * missing, or only the device's copy from an earlier launch — recovers
 * there once the network is back, instead of staying as it was until the
 * next cold start. Whatever the screen draws meanwhile (the stale copy, a
 * placeholder, a retry row) is the screen's choice; this only retries.
 */
export function useAccountRecovery(): void {
  const needsRefresh = accountNeedsRefresh(useAuth());
  useFocusEffect(
    useCallback(() => {
      if (!needsRefresh) return;
      // Deferred like the auth listener's own refresh, so the request never
      // starts while supabase-js holds its auth lock. Concurrent calls share
      // one request, so overlapping with that refresh costs nothing.
      const timer = setTimeout(() => void refreshAccount(), 0);
      return () => clearTimeout(timer);
    }, [needsRefresh]),
  );
}
