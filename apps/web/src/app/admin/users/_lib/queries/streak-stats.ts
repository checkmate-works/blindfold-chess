import type { User } from '@supabase/supabase-js';

import type { StreakSettingsCounts, StreakSnapshot } from './streak';

/**
 * Current-streak bands, shortest first. `0` is every member of the population
 * without a streak running today or yesterday, including those who never
 * practised. The upper bands follow the lengths a member notices: two days,
 * most of a week, a week, two weeks, a month.
 */
export const STREAK_BUCKETS = ['0', '1', '2', '3-6', '7-13', '14-29', '30plus'] as const;
export type StreakBucket = (typeof STREAK_BUCKETS)[number];

export function resolveStreakBucket(current: number): StreakBucket {
  if (current >= 30) return '30plus';
  if (current >= 14) return '14-29';
  if (current >= 7) return '7-13';
  if (current >= 3) return '3-6';
  if (current === 2) return '2';
  if (current === 1) return '1';
  return '0';
}

export type StreakStat = { bucket: StreakBucket; count: number };

export type StreakSummary = StreakSettingsCounts & {
  /** Members whose current streak is at least 1. */
  activeStreaks: number;
  /** Members with a practice day on their own "today". */
  practisedToday: number;
};

export type StreakStats = { buckets: StreakStat[]; summary: StreakSummary };

/**
 * Members of `users` per current-streak band, every band present, plus the
 * summary counts. Members absent from `snapshots` have never practised and
 * count in the `0` band.
 */
export function aggregateStreakStats(
  users: readonly User[],
  snapshots: ReadonlyMap<string, StreakSnapshot>,
  settings: StreakSettingsCounts
): StreakStats {
  const counts = new Map<StreakBucket, number>(STREAK_BUCKETS.map((bucket) => [bucket, 0]));
  let activeStreaks = 0;
  let practisedToday = 0;

  for (const user of users) {
    const snapshot = snapshots.get(user.id);
    const current = snapshot?.current ?? 0;
    const bucket = resolveStreakBucket(current);
    counts.set(bucket, counts.get(bucket)! + 1);
    if (current > 0) activeStreaks += 1;
    if (snapshot && snapshot.lastPracticeDate >= snapshot.today) practisedToday += 1;
  }

  return {
    buckets: STREAK_BUCKETS.map((bucket) => ({ bucket, count: counts.get(bucket)! })),
    summary: { ...settings, activeStreaks, practisedToday },
  };
}
