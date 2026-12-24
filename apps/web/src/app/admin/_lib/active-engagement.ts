/**
 * How engaged the active members of a period are, free of database imports so
 * the client components can use the types.
 *
 * @design The measure is the number of active days
 *
 * It is counted from the member-days the active members KPI already reads,
 * and it says what it means: the member came on that many days. A weighted
 * score (a like 1 point, a practice 3) was turned down, because the weights
 * would be arbitrary and the resulting number would not tell what the member
 * did.
 */
import type { ActivityDay, MemberActivityDay } from './active-members';
import type { MetricSeries, PeriodRange, PeriodTotals } from './kpi-math';

/**
 * What one member did in a period, in days.
 *
 * The breakdown is in days too, not in numbers of posts or comments. Counts
 * are on another scale than the active days beside them and would put whoever
 * likes the most on top; days also come from the rows already read, without
 * another query.
 */
export type MemberEngagement = {
  userId: string;
  /** Days in the period on which the member was active. */
  activeDays: number;
  /** Those on which they finished a practice. */
  practiceDays: number;
  /**
   * Those on which they contributed (a post, comment, like and the like). A
   * day with a practice as well is in both, so the two can add up to more
   * than `activeDays`.
   */
  contributionDays: number;
  /** The last active day in the period, `YYYY-MM-DD`. */
  lastActiveDate: string;
};

/**
 * The groups of the active-days distribution: 1, 2–3, 4–7 and 8 or more days.
 *
 * They are fixed rather than scaled to the length of the period. Over the
 * default 28 days they read as less than weekly, about weekly, about twice a
 * week and more often. Scaled groups would change their meaning with every
 * change of the period. So in a 7-day period `d8plus` is always 0, as
 * intended.
 */
export const FREQUENCY_BUCKETS = ['d1', 'd2_3', 'd4_7', 'd8plus'] as const;
export type FrequencyBucket = (typeof FREQUENCY_BUCKETS)[number];

/** Members by how this period compares with the previous; see {@link classifyLifecycle}. */
export type LifecycleCounts = { new: number; retained: number; returned: number; churned: number };

/** `expEarned` is the net Exp of the period; cancelled grants are taken off. */
export type ActiveMemberEngagement = MemberEngagement & { expEarned: number };

/** `username` is null for a member without a profile. */
export type TopMember = ActiveMemberEngagement & { username: string | null };

export type ActiveEngagementOverview = {
  /** From 0 to 1; see {@link stickiness}. */
  stickiness: number | null;
  /**
   * Members by active days, one row per {@link FREQUENCY_BUCKETS} in that
   * order. `previousTotal` is 0 when the periods cannot be compared, for the
   * reason given at `lifecycle`.
   */
  frequency: (PeriodTotals & { bucket: FrequencyBucket })[];
  /**
   * Null when the previous period starts before practice days were recorded
   * (or none are). Nobody is known to have been absent on a day without
   * records, so members would be called returned who had been there all along.
   */
  lifecycle: LifecycleCounts | null;
  /** The members with the most active days, at most 10. */
  topMembers: TopMember[];
};

// `YYYY-MM-DD` keys order the same as the dates they name.
const isWithin = (date: string, { startDate, endDate }: PeriodRange) =>
  date >= startDate && date <= endDate;

/**
 * The {@link MemberEngagement} of every member active in `period`. `rows`
 * holds one row per member and day, as `mergeActivityDays` returns them; days
 * outside the period are ignored.
 */
export function summarizeEngagement(
  rows: readonly MemberActivityDay[],
  period: PeriodRange
): Map<string, MemberEngagement> {
  const byUser = new Map<string, MemberEngagement>();
  for (const { date, userId, practised, contributed } of rows) {
    if (!isWithin(date, period)) continue;
    const member = byUser.get(userId);
    byUser.set(userId, {
      userId,
      activeDays: (member?.activeDays ?? 0) + 1,
      practiceDays: (member?.practiceDays ?? 0) + (practised ? 1 : 0),
      contributionDays: (member?.contributionDays ?? 0) + (contributed ? 1 : 0),
      lastActiveDate: member && member.lastActiveDate > date ? member.lastActiveDate : date,
    });
  }
  return byUser;
}

/** The {@link FREQUENCY_BUCKETS} group of a member with `activeDays` (at least 1). */
export function frequencyBucketOf(activeDays: number): FrequencyBucket {
  if (activeDays <= 1) return 'd1';
  if (activeDays <= 3) return 'd2_3';
  if (activeDays <= 7) return 'd4_7';
  return 'd8plus';
}

/**
 * How many members were active on how many days, in both periods. Every
 * member is in one group, so a period's groups add up to its active members.
 * `isComparable` is whether the previous period is fully on record.
 */
export function frequencyDistribution(
  rows: readonly MemberActivityDay[],
  period: PeriodRange,
  previous: PeriodRange,
  isComparable: boolean
): ActiveEngagementOverview['frequency'] {
  const bucketsIn = (range: PeriodRange) =>
    [...summarizeEngagement(rows, range).values()].map((m) => frequencyBucketOf(m.activeDays));
  const current = bucketsIn(period);
  const before = isComparable ? bucketsIn(previous) : [];
  return FREQUENCY_BUCKETS.map((bucket) => ({
    bucket,
    total: current.filter((b) => b === bucket).length,
    previousTotal: before.filter((b) => b === bucket).length,
  }));
}

/**
 * Sort the members of both periods into, first match first:
 * - new: active in `period` and signed up in it (`signedUpInPeriod`)
 * - retained: active in both periods
 * - returned: active in `period` but not in `previous`. That includes a member
 *   who signed up earlier and is active for the first time.
 * - churned: active in `previous` but not in `period`
 *
 * The first three add up to the period's active members. Signing up is dated
 * as the New Users KPI dates it, by the UTC day of `auth.users.created_at`, so
 * a member new here is new there. Activity is dated by the member's own
 * calendar, so somebody west of UTC can be active on the day before the one
 * they signed up on; being new comes first, so they do not count as retained.
 */
export function classifyLifecycle(
  rows: readonly ActivityDay[],
  period: PeriodRange,
  previous: PeriodRange,
  signedUpInPeriod: ReadonlySet<string>
): LifecycleCounts {
  const activeIn = (range: PeriodRange) =>
    new Set(rows.filter((r) => isWithin(r.date, range)).map((r) => r.userId));
  const current = activeIn(period);
  const before = activeIn(previous);

  const counts: LifecycleCounts = { new: 0, retained: 0, returned: 0, churned: 0 };
  for (const userId of current) {
    if (signedUpInPeriod.has(userId)) counts.new += 1;
    else if (before.has(userId)) counts.retained += 1;
    else counts.returned += 1;
  }
  for (const userId of before) {
    if (!current.has(userId)) counts.churned += 1;
  }
  return counts;
}

/**
 * The average daily active members divided by the members active in the
 * period: 1 when every one of them came every day. Null when nobody was
 * active, as there is nothing to divide by.
 *
 * It belongs with the details of the active members metric, not on its KPI
 * card: the five cards share one layout, which a figure of one card alone
 * would complicate, and the ratio needs a sentence of explanation beside it.
 */
export function stickiness({
  avgPerDay,
  total,
}: Pick<MetricSeries, 'avgPerDay' | 'total'>): number | null {
  return total === 0 ? null : avgPerDay / total;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Most active days first, then the latest active day, then by id to be stable. */
function byActiveDays(a: MemberEngagement, b: MemberEngagement): number {
  return (
    b.activeDays - a.activeDays ||
    compareText(b.lastActiveDate, a.lastActiveDate) ||
    compareText(a.userId, b.userId)
  );
}

/**
 * The `limit` most engaged members, in the order `compareEngagement` gives
 * for `activeDays` descending.
 */
export function topEngaged<T extends MemberEngagement>(members: Iterable<T>, limit: number): T[] {
  return [...members].sort(byActiveDays).slice(0, limit);
}

export const ENGAGEMENT_SORT_KEYS = [
  'activeDays',
  'practiceDays',
  'contributionDays',
  'expEarned',
  'lastActive',
] as const;
export type EngagementSortKey = (typeof ENGAGEMENT_SORT_KEYS)[number];

/**
 * Comparator for a list of members sorted by one column. Ties are broken the
 * same way in both directions: most active days, then the latest active day,
 * then the id, so that paging through the list neither repeats nor skips
 * anybody.
 */
export function compareEngagement(
  key: EngagementSortKey,
  direction: 'asc' | 'desc'
): (a: ActiveMemberEngagement, b: ActiveMemberEngagement) => number {
  const sign = direction === 'asc' ? 1 : -1;
  return (a, b) => {
    const order =
      key === 'lastActive' ? compareText(a.lastActiveDate, b.lastActiveDate) : a[key] - b[key];
    return order === 0 ? byActiveDays(a, b) : sign * order;
  };
}
