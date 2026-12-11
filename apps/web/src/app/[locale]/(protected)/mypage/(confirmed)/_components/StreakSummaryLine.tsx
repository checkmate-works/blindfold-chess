'use client';

import { useEffect, useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  type StreakSummary,
  currentTimeZone,
  streakSummary,
} from '@blindfold-chess/features/streak';

import { captureError } from '@/lib/sentry/capture-error';

import { getStreakNote } from '@/app/[locale]/_actions/getStreakNote';
import { StreakFlameButton } from '@/app/[locale]/_components/streak/StreakFlameButton';

/**
 * The streak (連続練習日数) beside the title of My Page's activity card:
 * a flame and "3-day streak · best 10 days". The flame opens the
 * invitation to the app's daily reminder (`StreakFlameButton`).
 *
 * Which figures appear is `streakSummary`'s decision, shared with the app:
 * nothing below two days, nothing for a member who turned the streak off,
 * and nothing while loading or when the read fails. It sits on the title's
 * line, so appearing late moves nothing on the page.
 *
 * Read from the browser rather than with the page's data, because "today"
 * depends on the device's time zone and the server renders in UTC.
 */
export function StreakSummaryLine() {
  const t = useTranslations('Streak');
  const [summary, setSummary] = useState<StreakSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    getStreakNote(currentTimeZone())
      .then((value) => {
        if (!cancelled) setSummary(streakSummary(value));
      })
      .catch((error: unknown) => {
        // A missing line is harmless; the report keeps a systemic failure visible.
        captureError(error, '[StreakSummaryLine] getStreakNote');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!summary) return null;
  const parts = [
    summary.current !== null ? t('note', { days: summary.current }) : null,
    summary.longest !== null ? t('longest', { days: summary.longest }) : null,
  ].filter((part) => part !== null);

  return (
    <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
      <StreakFlameButton />
      {parts.join(' · ')}
    </span>
  );
}
