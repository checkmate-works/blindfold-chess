'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { Skeleton } from '@/app/[locale]/_components/Skeleton';
import {
  toggleKnobClass,
  toggleTrackClass,
} from '@/app/[locale]/_components/toggle-switch-classes';

import { getStreakSettings, setStreakDisplay } from '../_actions';
import { SettingLoadError } from './SettingLoadError';
import { useLoadedSetting } from './use-loaded-setting';

/** Same footprint as the real toggle row, so nothing shifts when it loads. */
function StreakSettingsSkeleton() {
  return (
    <ul className="divide-y divide-border">
      <li className="flex items-center justify-between gap-3 py-3">
        <Skeleton className="h-4 w-40 rounded-md" />
        <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
      </li>
    </ul>
  );
}

/**
 * Streak (連続練習日数) settings on the web: whether the streak is shown.
 *
 * The reminder is a push notification, which only the app can receive, so
 * the web says where to turn it on and shows whether it is on, without a
 * switch of its own.
 */
export function StreakSettings() {
  const t = useTranslations('Preferences');
  const { value: settings, loadFailed, reload, save } = useLoadedSetting(getStreakSettings);

  function toggleDisplay() {
    if (!settings) return;
    const next = !settings.displayEnabled;
    save(
      (current) => ({ ...current, displayEnabled: next }),
      () => setStreakDisplay(next)
    );
  }

  return (
    <section className="mt-8">
      <h2 className="mb-1 text-sm font-semibold text-foreground">{t('streak.title')}</h2>
      <p className="mb-4 text-sm text-muted-foreground">{t('streak.description')}</p>
      {loadFailed ? (
        <SettingLoadError onRetry={reload} />
      ) : settings === null ? (
        <StreakSettingsSkeleton />
      ) : (
        <ul className="divide-y divide-border">
          <li className="py-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-foreground">{t('streak.display')}</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.displayEnabled}
                aria-label={t('streak.display')}
                onClick={toggleDisplay}
                className={`${toggleTrackClass('setting', settings.displayEnabled)} shrink-0`}
              >
                <span className={toggleKnobClass('setting', settings.displayEnabled)} />
              </button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{t('streak.displayHelp')}</p>
          </li>
          <li className="py-3">
            <p className="text-sm text-foreground">{t('streak.reminder')}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {settings.reminderEnabled && settings.reminderTime
                ? t('streak.reminderOnInApp', { time: settings.reminderTime })
                : t('streak.reminderOffInApp')}
            </p>
          </li>
        </ul>
      )}
    </section>
  );
}
