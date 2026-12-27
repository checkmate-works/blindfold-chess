'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { MUTABLE_NOTIFICATION_TYPES } from '@/lib/notifications/mutable-types';
import type { MutableNotificationType } from '@/lib/notifications/mutable-types';

import { setNotificationMute } from '@/app/[locale]/_actions/setNotificationMute';
import { Skeleton } from '@/app/[locale]/_components/Skeleton';
import {
  toggleKnobClass,
  toggleTrackClass,
} from '@/app/[locale]/_components/toggle-switch-classes';

import { getNotificationMutes } from '../_actions';
import { SettingLoadError } from './SettingLoadError';
import { useLoadedSetting } from './use-loaded-setting';

const loadMutedTypes = async () => new Set(await getNotificationMutes());

/**
 * Shaped identically to the real `<li>` rows below (same `py-3` height, same
 * `h-5 w-9` switch footprint) so nothing shifts once `getNotificationMutes`
 * resolves and the real list replaces this.
 */
function NotificationSettingsSkeleton() {
  return (
    <ul className="divide-y divide-border">
      {MUTABLE_NOTIFICATION_TYPES.map((type) => (
        <li key={type} className="flex items-center justify-between gap-3 py-3">
          <Skeleton className="h-4 w-32 rounded-md" />
          <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

export function NotificationSettings() {
  const t = useTranslations('Preferences');
  const { value: mutedTypes, loadFailed, reload, save } = useLoadedSetting(loadMutedTypes);

  function toggle(type: MutableNotificationType) {
    if (!mutedTypes) return;
    const isCurrentlyMuted = mutedTypes.has(type);
    save(
      (current) => {
        const next = new Set(current);
        if (isCurrentlyMuted) {
          next.delete(type);
        } else {
          next.add(type);
        }
        return next;
      },
      () => setNotificationMute(type, !isCurrentlyMuted)
    );
  }

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">{t('notifications.description')}</p>
      {loadFailed ? (
        <SettingLoadError onRetry={reload} />
      ) : mutedTypes === null ? (
        <NotificationSettingsSkeleton />
      ) : (
        <ul className="divide-y divide-border">
          {MUTABLE_NOTIFICATION_TYPES.map((type) => {
            const enabled = !mutedTypes.has(type);
            return (
              // Preferences.notifications.types.<MutableNotificationType>: Preferences.notifications.types.new_position, Preferences.notifications.types.new_chunk_draft, Preferences.notifications.types.chunk_published, Preferences.notifications.types.new_game, Preferences.notifications.types.new_comment_on_topic, Preferences.notifications.types.game_chunk_linked, Preferences.notifications.types.repertoire_chunk_linked (MUTABLE_NOTIFICATION_TYPES)
              <li key={type} className="flex items-center justify-between gap-3 py-3">
                <span className="text-sm text-foreground">{t(`notifications.types.${type}`)}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={t(`notifications.types.${type}`)}
                  onClick={() => toggle(type)}
                  className={`${toggleTrackClass('setting', enabled)} shrink-0`}
                >
                  <span className={toggleKnobClass('setting', enabled)} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
