/**
 * Where a member registered: the web app, or the iOS / Android app.
 *
 * "Registered" means the moment the profile was created with its username
 * (`createProfileForUser`), not the moment the Supabase Auth user appeared.
 * The auth user is created in places the server never sees — the app's Sign
 * in with Apple goes straight to Supabase (`signInWithIdToken`) — while
 * every profile is created through one function that both the web form and
 * the mobile API call, so that is the only point where the platform can be
 * recorded for every member.
 */
export const SIGNUP_PLATFORMS = ['web', 'ios', 'android'] as const;

export type SignupPlatform = (typeof SIGNUP_PLATFORMS)[number];

/**
 * The header the mobile app sends on every mobile API request, carrying
 * React Native's `Platform.OS`.
 */
export const APP_PLATFORM_HEADER = 'x-app-platform';

/**
 * The platform a mobile API request came from, read from
 * `X-App-Platform`. `null` for anything but `ios` / `android`: a build from
 * before the header existed sends none, and the react-native-web preview
 * sends `web`, which is not a registration through the web app.
 */
export function appPlatformOf(request: Request): SignupPlatform | null {
  const value = request.headers.get(APP_PLATFORM_HEADER);
  return value === 'ios' || value === 'android' ? value : null;
}
