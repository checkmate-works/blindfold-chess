import { isSupportedLocale } from '@blindfold-chess/features/locale';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import {
  isExpoPushToken,
  isPushPlatform,
  registerPushToken,
  unregisterPushToken,
} from '@/lib/push/tokens';

export const dynamic = 'force-dynamic';

function field(body: unknown, name: string): unknown {
  return typeof body === 'object' && body !== null
    ? (body as Record<string, unknown>)[name]
    : undefined;
}

/**
 * Registers this device's Expo push token for the signed-in member, or
 * refreshes it (`{ token, platform, locale }`; pushes to the device are
 * written in `locale`, the app's language). The app calls it when the member
 * turns on something that sends pushes, and on launch at most once a day
 * while one is on. A token another account registered moves to this one.
 *
 * - 400 `invalid_input` — not an Expo push token, a platform other than
 *   `ios` / `android`, or a locale the site does not support.
 */
export async function POST(request: Request) {
  return withMobileErrors('push-tokens', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request);
    const token = field(body, 'token');
    const platform = field(body, 'platform');
    const locale = field(body, 'locale');
    if (
      !isExpoPushToken(token) ||
      !isPushPlatform(platform) ||
      typeof locale !== 'string' ||
      !isSupportedLocale(locale)
    ) {
      return mobileError('invalid_input', 400);
    }
    await registerPushToken(auth.user.id, token, platform, locale);
    return mobileJson({ ok: true });
  });
}

/**
 * Forgets this device (`{ token }`) for the signed-in member. The app calls it
 * before signing out, while it still holds the session this request needs.
 * Answers 200 whether or not the token was theirs.
 */
export async function DELETE(request: Request) {
  return withMobileErrors('push-tokens', async () => {
    // Banned members must still be able to remove this device and sign out.
    const auth = await authorizeMobileRequest(request, { allowBanned: true });
    if (!auth.ok) return auth.response;
    const token = field(await readJsonBody(request), 'token');
    if (!isExpoPushToken(token)) return mobileError('invalid_input', 400);
    await unregisterPushToken(auth.user.id, token);
    return mobileJson({ ok: true });
  });
}

export const OPTIONS = mobilePreflight;
