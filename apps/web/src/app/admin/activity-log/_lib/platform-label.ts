import type { ServerTranslator } from '@/i18n/translator';

import { ACTIVITY_PLATFORMS, type ActivityPlatform } from '@/lib/users/activity-platform';

/** An entry with no platform: written before it was recorded. */
export const PLATFORM_NOT_RECORDED = 'none';

export type ActivityPlatformBucket = ActivityPlatform | typeof PLATFORM_NOT_RECORDED;

/** The `?platform=` values, in filter order. */
export const ACTIVITY_PLATFORM_BUCKETS = [
  ...ACTIVITY_PLATFORMS,
  PLATFORM_NOT_RECORDED,
] as const satisfies readonly ActivityPlatformBucket[];

export type ActivityPlatformNames = Record<ActivityPlatformBucket, string>;

export function buildActivityPlatformNames(t: ServerTranslator): ActivityPlatformNames {
  return {
    web: t('activityLogTable.platformWeb'),
    ios: t('activityLogTable.platformIos'),
    android: t('activityLogTable.platformAndroid'),
    app_unknown: t('activityLogTable.platformAppUnknown'),
    none: t('activityLogTable.platformNotRecorded'),
  };
}
