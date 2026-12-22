import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { useFocusEffect } from "expo-router";

/**
 * The notice a snackbar shows, taken from a one-notice store
 * (`createExpiringNotice`) by the focused screen only: of two screens mounted
 * under one another the top one shows it, and leaving the screen takes it
 * away.
 *
 * `leaving` is a ref the screen sets to true before it navigates away.
 * expo-router only queues `router.back()`, so the screen still has the focus
 * when a notice is posted right after it; without the ref it would take the
 * notice and be unmounted with it. A ref rather than state, so that it
 * already holds when the post renders the snackbar.
 */
export function useFocusedNotice<N>(
  store: {
    subscribe: (listener: () => void) => () => void;
    get: () => N | null;
    take: () => N | null;
  },
  leaving?: RefObject<boolean>,
): { shown: N | null; onDismiss: () => void } {
  const { subscribe, get, take } = store;
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const pending = useSyncExternalStore(subscribe, get);
  const [shown, setShown] = useState<N | null>(null);

  useEffect(() => {
    if (!focused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the focus comes from a navigation callback, not from render
      setShown(null);
      return;
    }
    if (!pending || leaving?.current) return;
    const notice = take();
    if (notice) setShown(() => notice);
  }, [focused, pending, leaving, take]);

  const onDismiss = useCallback(() => setShown(null), []);
  return { shown, onDismiss };
}
