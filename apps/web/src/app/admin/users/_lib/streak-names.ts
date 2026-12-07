import type { ServerTranslator } from '@/i18n/translator';

import { STREAK_BUCKETS } from './queries/streak-stats';

/**
 * Current-streak band id → display label, for the admin users screens.
 *
 * Shared between the list and the stats chart for the same reason as
 * `buildLevelBucketNames`: the distribution bar navigates into the filtered
 * list, so the bar and the filter badge it produces must name the band alike.
 */
export function buildStreakBucketNames(t: ServerTranslator): Record<string, string> {
  return Object.fromEntries(
    // Admin.stats.streakBuckets.<bucket>: Admin.stats.streakBuckets.0, Admin.stats.streakBuckets.1, Admin.stats.streakBuckets.2, Admin.stats.streakBuckets.3-6, Admin.stats.streakBuckets.7-13, Admin.stats.streakBuckets.14-29, Admin.stats.streakBuckets.30plus (STREAK_BUCKETS)
    STREAK_BUCKETS.map((bucket) => [bucket, t(`stats.streakBuckets.${bucket}`)])
  );
}
