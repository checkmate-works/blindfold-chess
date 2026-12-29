import 'server-only';

import {
  FLAGGED_CONTENT_KINDS,
  type FlaggedContentKind,
  flaggedContentHref,
} from '@/lib/moderation/flagged-content/kinds';
import { countFlaggedContent } from '@/lib/moderation/flagged-content/queries';
import {
  type ReportedTargetRow,
  countOpenReportedTargets,
  listReportedTargets,
} from '@/lib/moderation/reports/queue';

import type { AdminBadgeVariant } from '../_components/AdminBadge';
import {
  type CheckConfiguration,
  avatarCheckConfiguration,
  postTextCheckConfiguration,
} from '../content-checks/_lib/configuration';
import {
  AVATAR_WAITING_THRESHOLDS,
  POST_TEXT_WAITING_THRESHOLDS,
  STATUS_BADGES,
  type WaitingAge,
  type WaitingAgeThresholds,
  waitingAge,
} from '../content-checks/_lib/display';
import { getAvatarCheckStatus, getPostTextCheckStatus } from '../content-checks/_lib/queries';
import { type ReportAge, reportAge } from '../reports/_lib/report-display';

/** Open reports shown on the overview itself; the rest are one click away. */
const OLDEST_REPORTS_SHOWN = 5;

/** How long the oldest item of a queue has waited, and since when. */
type OldestWaiting<Age> = Age & { since: Date };

/** One queue with something to decide in it, or nothing. */
export type PendingDecision = {
  label: string;
  /** The queue where these are decided. */
  href: string;
  count: number;
  /** `danger` while anything is left, `neutral` at zero. */
  variant: Extract<AdminBadgeVariant, 'danger' | 'neutral'>;
  /** Reports only: they are to be looked at within 24 hours, flagged content has no deadline. */
  oldest: OldestWaiting<ReportAge> | null;
};

/**
 * Whether one automated check is set up and getting through its queue. The
 * text check's queue is that of the posts, as on `/admin/content-checks`:
 * its cron takes them before games, game comments and bios, so a wait there
 * is the first sign that it is not getting through.
 */
export type CheckHealth = {
  label: string;
  status: { variant: AdminBadgeVariant; label: string };
  /** `null` when nothing is in the queue. */
  oldest: OldestWaiting<WaitingAge> | null;
};

export type ModerationOverview = {
  /** Reports first, then each kind of flagged content, whatever their counts. */
  decisions: PendingDecision[];
  /** Oldest first, each with how long it has waited. */
  oldestReports: (ReportedTargetRow & { age: ReportAge })[];
  checks: CheckHealth[];
};

const FLAGGED_LABELS: Record<FlaggedContentKind, string> = {
  avatar: 'Flagged avatars',
  bio: 'Flagged bios',
  post: 'Flagged posts',
  game: 'Flagged games',
  game_comment: 'Flagged game comments',
  chunk: 'Flagged chunks',
  chunk_edit_request: 'Flagged chunk edit requests',
  problem: 'Flagged problems',
  problem_revision: 'Flagged problem edits',
  position_edit_request: 'Flagged problem edit requests',
  article: 'Flagged member articles',
};

/** Everything `/admin/moderation` shows, read in parallel, with ages as of `now`. */
export async function getModerationOverview(now: Date): Promise<ModerationOverview> {
  const [openReports, { rows }, flagged, avatarCheck, textCheck] = await Promise.all([
    countOpenReportedTargets(),
    listReportedTargets({ status: 'open', page: 1, pageSize: OLDEST_REPORTS_SHOWN }),
    countFlaggedContent(),
    getAvatarCheckStatus(),
    getPostTextCheckStatus(now),
  ]);

  const oldestReports = rows.map((row) => ({ ...row, age: reportAge(row.firstReportedAt, now) }));
  const oldestReport = oldestReports.at(0);

  return {
    decisions: [
      {
        ...pending('Open reports', '/admin/reports', openReports),
        oldest: oldestReport ? { ...oldestReport.age, since: oldestReport.firstReportedAt } : null,
      },
      ...FLAGGED_CONTENT_KINDS.map((kind) =>
        pending(FLAGGED_LABELS[kind], flaggedContentHref(kind), flagged[kind])
      ),
    ],
    oldestReports,
    checks: [
      checkHealth(
        'Avatar check',
        avatarCheckConfiguration(),
        avatarCheck.oldestWaitingSince,
        now,
        AVATAR_WAITING_THRESHOLDS
      ),
      checkHealth(
        'Post text check',
        postTextCheckConfiguration(),
        textCheck.oldestQueuedSince,
        now,
        POST_TEXT_WAITING_THRESHOLDS
      ),
    ],
  };
}

function pending(label: string, href: string, count: number): PendingDecision {
  return { label, href, count, variant: count > 0 ? 'danger' : 'neutral', oldest: null };
}

function checkHealth(
  label: string,
  configuration: CheckConfiguration,
  since: Date | null,
  now: Date,
  thresholds: WaitingAgeThresholds
): CheckHealth {
  return {
    label,
    status: STATUS_BADGES[configuration.status],
    oldest: since ? { ...waitingAge(since, now, thresholds), since } : null,
  };
}
