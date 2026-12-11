'use client';

import { useEffect, useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  STREAK_NOTE_MIN_DAYS,
  type StreakDisplay,
  currentTimeZone,
} from '@blindfold-chess/features/streak';

import { captureError } from '@/lib/sentry/capture-error';

import { getStreakNote } from '@/app/[locale]/_actions/getStreakNote';
import { StreakFlameButton } from '@/app/[locale]/_components/streak/StreakFlameButton';

/**
 * The streak (連続練習日数) as a few quiet words beside the Exp label on a
 * result screen: "· 5-day streak", led by a flame (`StreakIcon`).
 * The flame opens the invitation to the app's daily reminder
 * (`StreakFlameButton`).
 *
 * @design Says something only when there is something good to say
 *
 * Nothing is shown below {@link STREAK_NOTE_MIN_DAYS}, for a member who turned
 * the streak off, or while loading, so the note never reads as a warning: no
 * "0 days", no "streak lost", no count-down. It sits inline in a row whose
 * height is set by the Exp figure next to it, so appearing late moves nothing
 * on the page.
 *
 * Mounted only where Exp was granted to a signed-in member, after the save:
 * the practice day it counts is written with that grant.
 */
export function StreakNote() {
  const t = useTranslations('Streak');
  const [streak, setStreak] = useState<StreakDisplay>(null);

  useEffect(() => {
    let cancelled = false;
    getStreakNote(currentTimeZone())
      .then((value) => {
        if (!cancelled) setStreak(value);
      })
      .catch((error: unknown) => {
        // A missing note is harmless; the report keeps a systemic failure visible.
        captureError(error, '[StreakNote] getStreakNote');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!streak || streak.current < STREAK_NOTE_MIN_DAYS) return null;
  return (
    <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs font-normal text-muted-foreground">
      ·
      <StreakFlameButton />
      {t('note', { days: streak.current })}
    </span>
  );
}
