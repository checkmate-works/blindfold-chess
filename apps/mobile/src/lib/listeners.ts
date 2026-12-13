/**
 * The listener set behind a module-level store: what `useSyncExternalStore`
 * subscribes to, and what the store calls after it changes its value.
 */
export type Listeners = {
  /** Adds `listener` and returns the function that removes it again. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Calls every listener; the store calls this after each change. */
  readonly notify: () => void;
  /** Drops every listener, for a store's reset between tests. */
  readonly clear: () => void;
};

export function createListeners(): Listeners {
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notify() {
      for (const listener of listeners) listener();
    },
    clear() {
      listeners.clear();
    },
  };
}
