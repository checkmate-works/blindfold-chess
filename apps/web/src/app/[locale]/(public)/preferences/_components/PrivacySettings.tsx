'use client';

import { useEffect, useState, useTransition } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { ProfileVisibility } from '@/lib/users/profile-visibility';

import { Skeleton } from '@/app/[locale]/_components/Skeleton';
import {
  toggleKnobClass,
  toggleTrackClass,
} from '@/app/[locale]/_components/toggle-switch-classes';

import {
  getLeaderboardVisibility,
  getProfileVisibility,
  setLeaderboardVisibility,
  setProfileVisibility,
} from '../_actions';

/**
 * Shaped identically to the real toggle rows below (same `py-3` height, same
 * `h-5 w-9` switch footprint) so nothing shifts once the current values
 * resolve and the real rows replace this.
 */
function PrivacySettingsSkeleton() {
  return (
    <ul className="divide-y divide-border">
      {[0, 1].map((i) => (
        <li key={i} className="flex items-center justify-between gap-3 py-3">
          <Skeleton className="h-4 w-48 rounded-md" />
          <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
        </li>
      ))}
    </ul>
  );
}

function ToggleRow({
  label,
  help,
  checked,
  onToggle,
}: {
  label: string;
  help: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-foreground">{label}</span>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          onClick={onToggle}
          className={`${toggleTrackClass('setting', checked)} shrink-0`}
        >
          <span className={toggleKnobClass('setting', checked)} />
        </button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{help}</p>
    </li>
  );
}

/**
 * Privacy tab: the profile visibility (`ProfileVisibility` in
 * `@/lib/users/profile-visibility`) and the leaderboard opt-out
 * (`hiddenFromLeaderboard` in schema/auth.ts). The two are independent — a
 * private member stays on the boards, anonymously, unless they also opt out.
 *
 * Profile visibility is a switch because it has two values today. A
 * follower-only value would make it a choice of three, and this row a radio
 * group; the stored value is already a string for that reason.
 */
export function PrivacySettings() {
  const t = useTranslations('Preferences');
  // null = still loading the current values.
  const [settings, setSettings] = useState<{
    leaderboardHidden: boolean;
    profileVisibility: ProfileVisibility;
  } | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    Promise.all([getLeaderboardVisibility(), getProfileVisibility()]).then(
      ([leaderboardHidden, profileVisibility]) => {
        if (!cancelled) setSettings({ leaderboardHidden, profileVisibility });
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleLeaderboard() {
    if (settings === null) return;
    const next = !settings.leaderboardHidden;
    setSettings({ ...settings, leaderboardHidden: next });
    startTransition(async () => {
      await setLeaderboardVisibility(next);
    });
  }

  function toggleProfile() {
    if (settings === null) return;
    const next: ProfileVisibility = settings.profileVisibility === 'private' ? 'public' : 'private';
    setSettings({ ...settings, profileVisibility: next });
    startTransition(async () => {
      await setProfileVisibility(next);
    });
  }

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">{t('privacy.description')}</p>
      {settings === null ? (
        <PrivacySettingsSkeleton />
      ) : (
        <ul className="divide-y divide-border">
          <ToggleRow
            label={t('privacy.privateProfile')}
            help={t('privacy.privateProfileHelp')}
            checked={settings.profileVisibility === 'private'}
            onToggle={toggleProfile}
          />
          <ToggleRow
            label={t('privacy.hideFromLeaderboard')}
            help={t('privacy.hideFromLeaderboardHelp')}
            checked={settings.leaderboardHidden}
            onToggle={toggleLeaderboard}
          />
        </ul>
      )}
    </div>
  );
}
