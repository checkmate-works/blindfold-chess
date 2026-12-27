import { relativeAge } from '@blindfold-chess/features/utils';

/**
 * Format a date as relative time string using Intl.RelativeTimeFormat.
 * Examples: "11 hours ago", "2 days ago" / "11時間前", "2日前". The steps are
 * `relativeAge`'s, which the app's timeline shares.
 *
 * `now` is the reference instant, defaulting to the current time so the ~10
 * rendering call sites stay unchanged. Passing it explicitly is what makes
 * the boundaries testable (59s -> "just now" vs 60s -> "1 minute ago", the
 * 30-day month rollover, the 365-day year rollover) without freezing the
 * process clock, which is how the whole suite for this function had to be
 * written.
 */
export function formatRelativeTime(
  date: Date,
  locale: string,
  justNowLabel: string,
  now: number = Date.now()
): string {
  const age = relativeAge(now - date.getTime());
  if (age.unit === 'now') return justNowLabel;
  return new Intl.RelativeTimeFormat(locale, { numeric: 'always' }).format(-age.count, age.unit);
}
