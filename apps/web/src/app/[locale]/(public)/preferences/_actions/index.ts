'use server';

import type { StreakSettings } from '@blindfold-chess/features/streak';

import { getAuthenticatedUser } from '@/lib/auth';
import { isMutableNotificationType } from '@/lib/notifications/mutable-types';
import type { MutableNotificationType } from '@/lib/notifications/mutable-types';
import { getMutedNotificationTypes, setNotificationTypeMuted } from '@/lib/notifications/mutes';
import { readStreakSettings, writeStreakDisplay } from '@/lib/streak/preferences';
import { readLeaderboardHidden, writeLeaderboardHidden } from '@/lib/users/leaderboard-visibility';
import { isProfileVisibility } from '@/lib/users/profile-visibility';
import type { ProfileVisibility } from '@/lib/users/profile-visibility';
import {
  readProfileVisibility,
  writeProfileVisibility,
} from '@/lib/users/profile-visibility-store';

export async function getNotificationMutes(): Promise<MutableNotificationType[]> {
  const user = await getAuthenticatedUser();
  return getMutedNotificationTypes(user.id);
}

export async function setNotificationMute(type: string, muted: boolean): Promise<void> {
  const user = await getAuthenticatedUser();
  // Defensive runtime check: this action is callable directly over the
  // network, so a caller could send a `type` outside the union despite the
  // client only ever offering MUTABLE_NOTIFICATION_TYPES as toggles.
  if (!isMutableNotificationType(type)) return;

  await setNotificationTypeMuted(user.id, type, muted);
}

/** Whether the signed-in user has opted out of public leaderboards. */
export async function getLeaderboardVisibility(): Promise<boolean> {
  const user = await getAuthenticatedUser();
  return readLeaderboardHidden(user.id);
}

export async function setLeaderboardVisibility(hidden: boolean): Promise<void> {
  const user = await getAuthenticatedUser();
  await writeLeaderboardHidden(user.id, hidden);
}

/**
 * The signed-in user's streak settings. The reminder fields are read-only on
 * the web: reminders are push notifications, which only the app can receive,
 * so they are switched on and timed in the app.
 */
export async function getStreakSettings(): Promise<StreakSettings> {
  const user = await getAuthenticatedUser();
  const { displayEnabled, reminderEnabled, reminderTime } = await readStreakSettings(user.id);
  return { displayEnabled, reminderEnabled, reminderTime };
}

export async function setStreakDisplay(displayEnabled: boolean): Promise<void> {
  const user = await getAuthenticatedUser();
  // Callable directly over the network, so the value is not trusted to be a boolean.
  if (typeof displayEnabled !== 'boolean') return;
  await writeStreakDisplay(user.id, displayEnabled);
}

/** The signed-in user's profile visibility (`public` / `private`). */
export async function getProfileVisibility(): Promise<ProfileVisibility> {
  const user = await getAuthenticatedUser();
  return readProfileVisibility(user.id);
}

export async function setProfileVisibility(visibility: ProfileVisibility): Promise<void> {
  const user = await getAuthenticatedUser();
  // Callable directly over the network, so the value is not trusted to be a member.
  if (!isProfileVisibility(visibility)) return;
  await writeProfileVisibility(user.id, visibility);
}
