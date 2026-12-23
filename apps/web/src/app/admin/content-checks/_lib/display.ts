import type { AdminBadgeVariant } from '../../_components/AdminBadge';
import type { CheckConfiguration } from './configuration';

/**
 * Labels and thresholds for the content check status panel, and for the
 * summary of it on the moderation overview (`/admin/moderation`), so that both
 * say the same of a check. The admin surface is English-only, so these are
 * written here rather than in the message files.
 */

/** How each {@link CheckConfiguration} status is shown. */
export const STATUS_BADGES: Record<
  CheckConfiguration['status'],
  { variant: AdminBadgeVariant; label: string }
> = {
  configured: { variant: 'success', label: 'Configured' },
  unconfigured: { variant: 'danger', label: 'Not configured' },
  stub: { variant: 'info', label: 'Stub (not production)' },
};

const MINUTE_MS = 60_000;

/**
 * When a waiting row's age turns `caution` and `danger`, in minutes. A
 * healthy cron keeps the oldest waiting row younger than a few of its runs,
 * so the thresholds follow each cron's interval.
 */
export type WaitingAgeThresholds = { cautionMinutes: number; dangerMinutes: number };

/**
 * The post text cron runs every 10 minutes, 25 posts a run. Three runs
 * without reaching a post is worth a look; two hours means it is not getting
 * through (or today's budget is spent, which the usage beside it shows).
 */
export const POST_TEXT_WAITING_THRESHOLDS: WaitingAgeThresholds = {
  cautionMinutes: 30,
  dangerMinutes: 120,
};

/**
 * The avatar cron runs hourly, 25 avatars a run, and an upload is normally
 * judged before it is stored, so anything waiting at all came from an upload
 * made while the check was unconfigured or failing. Three missed runs is
 * worth a look; a day means the cron is not getting through.
 */
export const AVATAR_WAITING_THRESHOLDS: WaitingAgeThresholds = {
  cautionMinutes: 180,
  dangerMinutes: 1440,
};

export type WaitingAge = {
  /** e.g. `25m`, `3h 10m`, `2d 4h`. */
  label: string;
  variant: 'neutral' | 'caution' | 'danger';
};

/** How long the oldest waiting row has waited, as the panel shows it. */
export function waitingAge(since: Date, now: Date, thresholds: WaitingAgeThresholds): WaitingAge {
  const minutes = Math.max(0, Math.floor((now.getTime() - since.getTime()) / MINUTE_MS));
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const label =
    days > 0 ? `${days}d ${hours % 24}h` : hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
  const variant =
    minutes >= thresholds.dangerMinutes
      ? 'danger'
      : minutes >= thresholds.cautionMinutes
        ? 'caution'
        : 'neutral';
  return { label, variant };
}

export type UsageLevel = {
  /** e.g. `1,234 / 6,666 (19%)`. */
  label: string;
  variant: 'neutral' | 'caution' | 'danger';
};

/**
 * `used` of a daily `cap`: `caution` from half of it (when the text check's
 * own notice goes out), `danger` once it is spent.
 */
export function usageLevel(used: number, cap: number): UsageLevel {
  const percent = cap > 0 ? Math.floor((used / cap) * 100) : 0;
  const label = `${used.toLocaleString('en-US')} / ${cap.toLocaleString('en-US')} (${percent}%)`;
  const variant = used >= cap ? 'danger' : used * 2 >= cap ? 'caution' : 'neutral';
  return { label, variant };
}
