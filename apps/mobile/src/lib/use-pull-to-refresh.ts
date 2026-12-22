import { useState } from "react";

/**
 * Pull to refresh over a screen's own reload: spread the result on its
 * `RefreshControl`. The spinner stays until `reload` settles; `reload` must
 * not reject, which the app's readers do not (they resolve to a failure the
 * screen draws).
 */
export function usePullToRefresh(reload: () => Promise<unknown>): {
  refreshing: boolean;
  onRefresh: () => Promise<void>;
} {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };
  return { refreshing, onRefresh };
}
