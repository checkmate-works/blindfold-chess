import type { Locale } from '@blindfold-chess/types';
import { and, eq, inArray, sql } from 'drizzle-orm';
import 'server-only';

import { db, pushTokens } from '@/lib/db';

export const PUSH_PLATFORMS = ['ios', 'android'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/**
 * An Expo push token as `getExpoPushTokenAsync` returns it:
 * `ExponentPushToken[...]`, or `ExpoPushToken[...]` from newer SDKs. Anything
 * else is refused before it reaches the table, since the sender would hand it
 * to Expo and get an error back for every reminder.
 */
const EXPO_PUSH_TOKEN = /^Expo(nent)?PushToken\[[^\]]{1,200}\]$/;

export function isExpoPushToken(value: unknown): value is string {
  return typeof value === 'string' && EXPO_PUSH_TOKEN.test(value);
}

export function isPushPlatform(value: unknown): value is PushPlatform {
  return typeof value === 'string' && (PUSH_PLATFORMS as readonly string[]).includes(value);
}

/**
 * Records that this device can reach `userId`, or refreshes the record.
 *
 * A token another account registered moves to this one: the device is signed
 * in as this member now, and the previous owner must stop getting pushes on
 * it. `last_seen_at` and the language are refreshed either way: the first
 * keeps the row out of the 90-day stale-token cleanup (`push_tokens` TSDoc),
 * the second is what the pushes to this device are written in.
 */
export async function registerPushToken(
  userId: string,
  token: string,
  platform: PushPlatform,
  locale: Locale
): Promise<void> {
  await db
    .insert(pushTokens)
    .values({ userId, expoPushToken: token, platform, locale })
    .onConflictDoUpdate({
      target: pushTokens.expoPushToken,
      set: { userId, platform, locale, lastSeenAt: sql`now()` },
    });
}

/**
 * Forgets this device for `userId`, when the app signs out. Scoped to the
 * member, so a request can only remove a token that is currently theirs.
 */
export async function unregisterPushToken(userId: string, token: string): Promise<void> {
  await db
    .delete(pushTokens)
    .where(and(eq(pushTokens.userId, userId), eq(pushTokens.expoPushToken, token)));
}

/**
 * Deletes every device of `userId`, at account deletion: the account must
 * stop getting pushes at once, not when the purge's cascade runs 30 days
 * later.
 */
export async function deletePushTokensForUser(userId: string): Promise<void> {
  await db.delete(pushTokens).where(eq(pushTokens.userId, userId));
}

/**
 * Deletes tokens Expo reported as no longer registered (the app was removed,
 * or notifications were turned off in the OS settings). Sending to them again
 * only earns the same error.
 */
export async function deletePushTokens(tokens: readonly string[]): Promise<void> {
  if (tokens.length === 0) return;
  await db.delete(pushTokens).where(inArray(pushTokens.expoPushToken, [...tokens]));
}
