import { usePersistentSettings } from "@blindfold-chess/features/common/client";
import type { UsePersistentSettingsReturn } from "@blindfold-chess/features/common/client";

import { asyncStorageAdapter } from "./async-storage-adapter";

/**
 * Mobile-local wrapper that injects the AsyncStorage adapter into the shared
 * `usePersistentSettings` hook. Preserves the legacy `(storageKey, defaults)`
 * call signature so per-feature settings wrappers can adopt it with only an
 * import rename.
 *
 * Each practice module keeps its settings under a key of its own
 * (`"COORDINATE_QUIZ_SETTINGS"` …), on this device only. The web keeps its
 * copy in localStorage (`useLocalStorageSettings`) and nothing syncs the
 * two: what the platforms share is the hook and, where a module imports
 * them from `@blindfold-chess/features`, the defaults and validation — not
 * the values.
 */
export function useAsyncStorageSettings<T extends Record<string, unknown>>(
  storageKey: string,
  defaults: T,
): UsePersistentSettingsReturn<T> {
  return usePersistentSettings<T>({
    storageKey,
    defaults,
    storage: asyncStorageAdapter,
  });
}
