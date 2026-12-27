'use client';

import { useEffect, useState, useTransition } from 'react';

/**
 * The settings one preferences panel shows: read from the server when the
 * panel opens, then changed here and written in the background.
 *
 * `value` is `null` until the read is back, which is when the panel draws its
 * skeleton. `save` shows the new value at once and does not wait for `write`.
 *
 * @param load - Reads the current settings. Declare it outside the component:
 *   a new function is a new read.
 */
export function useLoadedSetting<T extends object>(
  load: () => Promise<T>
): {
  value: T | null;
  save: (next: T, write: () => Promise<unknown>) => void;
} {
  const [value, setValue] = useState<T | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    load().then((loaded) => {
      if (!cancelled) setValue(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  function save(next: T, write: () => Promise<unknown>) {
    setValue(next);
    startTransition(async () => {
      await write();
    });
  }

  return { value, save };
}
