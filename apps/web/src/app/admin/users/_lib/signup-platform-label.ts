import type { SignupPlatform } from '@/lib/users/signup-platform';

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
