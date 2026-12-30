// Per-domain schema slice — push notifications.
//
// `push_tokens`: where a member's devices can be reached by push.
import type { PushPlatform } from '@blindfold-chess/features/mobile-api';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { createdAtOnly, localeColumn } from './columns';

/**
 * Push Tokens — one row per app install that can receive push notifications.
 *
 * @description
 * An Expo push token per device, written by the app when the member turns on
 * something that sends pushes (today only the streak reminder). Not specific
 * to the streak: another kind of push would reuse these rows.
 *
 * @design A token is an address, not consent
 *
 * A row says where to send, never whether to. Every sender checks its own
 * opt-in first — the streak reminder reads `user_streak_preferences.
 * reminder_enabled` — so a token registered for one kind of push never lets a
 * different kind through.
 *
 * @design One device, one owner
 *
 * The token is unique. When another account signs in on the same device and
 * registers, the row moves to that account (`ON CONFLICT (expo_push_token) DO
 * UPDATE SET user_id`), so the previous account's pushes stop reaching a
 * device they no longer use. Signing out deletes the row first, while the app
 * still holds the session the request needs.
 *
 * @design Rows that stop working are removed
 *
 * A token Expo reports as `DeviceNotRegistered` (the app was uninstalled or
 * the permission withdrawn) is deleted by the sender. `last_seen_at` is
 * refreshed when the app registers on launch, at most once a day, and a
 * pg_cron job removes rows not seen for 90 days (`scheduled_jobs.sql`).
 *
 * @design The device's language travels with the token
 *
 * The server keeps no language per member: the web reads it from the URL and
 * the app from the device. A push is written before anyone opens anything, so
 * the app sends its current language (`SUPPORTED_LOCALES`) with every
 * registration, and the sender writes each push in the language of the
 * device it goes to. A language changed in the app arrives with the next
 * registration on launch.
 *
 * @design Native only, for now
 *
 * The web app has no service worker and sends no Web Push. A Web Push
 * subscription is an endpoint plus two keys, not one token; adding it means
 * new columns with a CHECK per `platform`, not a JSON value in
 * `expo_push_token`, whose uniqueness would then depend on key order.
 *
 * @design Private, server-only
 *
 * Expo delivers to anyone who knows a token unless the project requires its
 * access token for sending, so no client role reads the table: RLS on with no
 * policy and every privilege revoked (`drizzle/supabase/`). Deleted when the
 * account is deleted (`cleanUpDeletedAccount`), not at the purge, and the FK's
 * `ON DELETE CASCADE` covers the purge as well.
 */
export const pushTokens = pgTable(
  'push_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(), // references auth.users — FK defined in custom SQL
    platform: varchar('platform', { length: 10 }).$type<PushPlatform>().notNull(),
    expoPushToken: varchar('expo_push_token', { length: 255 }).notNull().unique(),
    locale: localeColumn(), // BCP 47, the app's language when it registered
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    ...createdAtOnly,
  },
  (table) => [
    index('idx_push_tokens_user').on(table.userId),
    check('push_tokens_chk_platform', sql`${table.platform} IN ('ios', 'android')`),
  ]
);

export type PushToken = typeof pushTokens.$inferSelect;
