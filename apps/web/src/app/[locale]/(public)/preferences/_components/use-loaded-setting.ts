'use client';

import { startTransition, useCallback, useEffect, useOptimistic, useState } from 'react';

import { unstable_rethrow } from 'next/navigation';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { captureError } from '@/lib/sentry/capture-error';

import { useToast } from '@/app/[locale]/_contexts/ToastContext';

/**
 * The settings one preferences panel shows: read from the server when the
 * panel opens, then changed here and written in the background.
 *
 * `value` is `null` until the read is back, which is when the panel draws its
 * skeleton, or `SettingLoadError` once `loadFailed` says the read did not
 * succeed.
 *
 * `save` shows the change at once. When `write` fails, the change is taken
 * back and a toast says it was not saved. It takes the change as a function
 * of the current value, not the value it results in, so that taking back one
 * failed change leaves another one made meanwhile in place.
 *
 * @param load - Reads the current settings. Declare it outside the component:
 *   a new function is a new read.
 */
export function useLoadedSetting<T extends object>(
  load: () => Promise<T>
): {
  value: T | null;
  loadFailed: boolean;
  reload: () => void;
  save: (change: (current: T) => T, write: () => Promise<unknown>) => void;
} {
  const t = useTranslations('Preferences');
  const { showToast } = useToast();
  const [saved, setSaved] = useState<T | null>(null);
  const [value, showChange] = useOptimistic(
    saved,
    (current: T | null, change: (current: T) => T) => current && change(current)
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (loaded) => {
        if (!cancelled) setSaved(loaded);
      },
      (error: unknown) => {
        // A lapsed session rejects with Next's redirect to sign-in, which the
        // router is already following.
        unstable_rethrow(error);
        captureError(error, 'Preferences: settings could not be loaded');
        if (!cancelled) setLoadFailed(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);

  const reload = useCallback(() => {
    setLoadFailed(false);
    setAttempt((previous) => previous + 1);
  }, []);

  function save(change: (current: T) => T, write: () => Promise<unknown>) {
    startTransition(async () => {
      showChange(change);
      try {
        await write();
      } catch (error) {
        // Navigation (the redirect to sign-in), not a failed write.
        unstable_rethrow(error);
        // Caught here because an error leaving a transition replaces the
        // whole page with the error boundary.
        showToast(t('saveFailed'), 'error');
        captureError(error, 'Preferences: setting could not be saved');
        return;
      }
      // An update after an `await` is outside the transition unless wrapped.
      startTransition(() => setSaved((current) => current && change(current)));
    });
  }

  return { value, loadFailed, reload, save };
}
