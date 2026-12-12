import type { ServerTranslator } from '@/i18n/translator';

import { SIGNUP_PLATFORMS, type SignupPlatform } from '@/lib/users/signup-platform';

/**
 * The `Admin.usersTable` key naming each signup platform, and the one for a
 * member with no `signup_platforms` row (registered before it was recorded,
 * or through an app build that did not say).
 */
export const SIGNUP_PLATFORM_I18N_KEY = {
  web: 'platformWeb',
  ios: 'platformIos',
  android: 'platformAndroid',
} as const satisfies Record<SignupPlatform, string>;

export const SIGNUP_PLATFORM_NOT_RECORDED_KEY = 'platformNotRecorded';

/** The `Admin.usersTable` key for a member's signup platform, recorded or not. */
export function signupPlatformLabelKey(platform: SignupPlatform | null | undefined) {
  return platform ? SIGNUP_PLATFORM_I18N_KEY[platform] : SIGNUP_PLATFORM_NOT_RECORDED_KEY;
}

/**
 * The bucket for a member with no recorded signup platform, as the `platform`
 * URL param spells it. Filterable like a platform, because "who registered
 * before the platform was recorded" is a question the admin asks too.
 */
export const PLATFORM_NOT_RECORDED = 'none';

/** A recorded signup platform, or {@link PLATFORM_NOT_RECORDED}. */
export type SignupPlatformBucket = SignupPlatform | typeof PLATFORM_NOT_RECORDED;

/** The buckets in filter / display order. */
export const SIGNUP_PLATFORM_BUCKETS = [
  ...SIGNUP_PLATFORMS,
  PLATFORM_NOT_RECORDED,
] as const satisfies readonly SignupPlatformBucket[];

/**
 * Whitelist for the `platform` URL param. Includes '' (= no filter). Anything
 * outside this list falls back to '' (filter cleared). Shared by the users
 * list and the user stats page, which accept the same filter.
 */
export const PLATFORM_FILTER_VALUES = ['', ...SIGNUP_PLATFORM_BUCKETS] as const;

export function signupPlatformBucketOf(
  platform: SignupPlatform | null | undefined
): SignupPlatformBucket {
  return platform ?? PLATFORM_NOT_RECORDED;
}

export type PlatformNames = Record<SignupPlatformBucket, string>;

/** Signup platform bucket → display label, for the list cell, filter and badge. */
export function buildPlatformNames(t: ServerTranslator): PlatformNames {
  return {
    web: t('usersTable.platformWeb'),
    ios: t('usersTable.platformIos'),
    android: t('usersTable.platformAndroid'),
    none: t('usersTable.platformNotRecorded'),
  };
}
