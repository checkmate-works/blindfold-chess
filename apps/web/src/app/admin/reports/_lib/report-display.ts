import {
  REPORT_REVIEW_DEADLINE_HOURS,
  type ReportReason,
  type ReportTargetType,
} from '@/lib/moderation/reports/types';

/**
 * English labels and thresholds for the report queue screens. The admin
 * surface is English-only, so these are written here rather than in the
 * message files.
 */

export const TARGET_TYPE_LABELS: Record<ReportTargetType, string> = {
  topic_post: 'Post / reply',
  game_comment: 'Game comment',
  user: 'Profile',
  chunk: 'Chunk',
  position: 'Position',
  game: 'Published game',
  article: 'Member article',
  chunk_edit_request: 'Chunk edit request',
  position_edit_request: 'Problem edit request',
};

export const REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam',
  harassment: 'Harassment',
  hate: 'Hate',
  sexual: 'Sexual',
  violence: 'Violence',
  privacy: 'Privacy',
  other: 'Other',
};

const HOUR_MS = 3_600_000;

/**
 * Reports are to be looked at within 24 hours of the first one, so an open
 * target turns `caution` at 20 hours (four left to act) and `danger` once
 * the 24 hours are up.
 */
export const REPORT_AGE_CAUTION_HOURS = 20;
export const REPORT_AGE_DANGER_HOURS = REPORT_REVIEW_DEADLINE_HOURS;

export type ReportAge = {
  /** Whole hours since the first report. */
  hours: number;
  /** e.g. `3h`, `1d 2h`. */
  label: string;
  variant: 'neutral' | 'caution' | 'danger';
};

/** How long a target has waited since its first report, as the queue shows it. */
export function reportAge(firstReportedAt: Date, now: Date): ReportAge {
  const hours = Math.max(0, Math.floor((now.getTime() - firstReportedAt.getTime()) / HOUR_MS));
  const days = Math.floor(hours / 24);
  const label = days > 0 ? `${days}d ${hours % 24}h` : `${hours}h`;
  const variant =
    hours >= REPORT_AGE_DANGER_HOURS
      ? 'danger'
      : hours >= REPORT_AGE_CAUTION_HOURS
        ? 'caution'
        : 'neutral';
  return { hours, label, variant };
}

/** The snapshot's text for a one-line cell: title, then body, then a placeholder. */
export function snapshotSummary(snapshot: { title: string | null; body: string | null }): string {
  return [snapshot.title, snapshot.body].filter(Boolean).join(' — ') || '(no text)';
}
