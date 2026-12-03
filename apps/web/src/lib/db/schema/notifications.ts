// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — notifications.
//
// In-app notification rows and per-user notification-type mutes.
import { sql } from 'drizzle-orm';
import { boolean, index, jsonb, pgTable, unique, uuid, varchar } from 'drizzle-orm/pg-core';

import { createdAtOnly } from './columns';

// Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    actorId: uuid('actor_id'),
    type: varchar('type', { length: 50 }).notNull(),
    targetType: varchar('target_type', { length: 50 }),
    targetId: uuid('target_id'),
    groupKey: varchar('group_key', { length: 255 }),
    metadata: jsonb('metadata').default({}),
    isRead: boolean('is_read').default(false).notNull(),
    ...createdAtOnly,
  },
  (table) => [
    index('idx_notifications_user_created').on(table.userId, table.createdAt),
    index('idx_notifications_unread')
      .on(table.userId)
      .where(sql`is_read = false`),
    index('idx_notifications_dedup').on(
      table.userId,
      table.type,
      table.actorId,
      table.targetType,
      table.targetId
    ),
    index('idx_notifications_group_key').on(table.userId, table.groupKey),
    index('idx_notifications_actor').on(table.actorId),
  ]
);

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;

/**
 * Per-user notification-type mutes.
 *
 * @design One row per (user, type), not a JSON column on `profiles`
 *
 * Mirrors `user_follows`: a mute is a fact about a (user, type) pair, so it
 * gets its own row rather than a JSONB array/bitmask settings blob. This
 * keeps "is this type muted for this recipient?" a single indexed point
 * lookup from the {@link createNotification} choke point
 * (`@/lib/notifications/notification.ts`) instead of a full-row read of a
 * settings document, and needs no migration if the mutable set changes.
 *
 * @design Not every notification `type` is eligible to appear here
 *
 * Only the "social feed" types a user opts into by following someone or
 * posting (new_position, new_chunk_draft, chunk_published, new_game,
 * new_comment_on_topic) are mutable. `announcement` and other
 * transactional/account types (follow, like, reply, *_grant,
 * achievement_granted, *_edit_request_*) are deliberately excluded from the
 * settings UI so a user can never accidentally silence something like a
 * ToS notice. The restriction is enforced by `MUTABLE_NOTIFICATION_TYPES` in
 * `@/lib/notifications/mutable-types.ts`, not by this table — `type` stays a
 * plain varchar so extending the mutable set later is app-code-only. The
 * reverse (shrinking the set, e.g. `new_post` removed 2026-07) is also
 * app-code-only: rows for a no-longer-mutable type may linger here but every
 * reader filters by the current list, so they are ignored (delivery resumes).
 */
export const notificationMutes = pgTable(
  'notification_mutes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(), // references auth.users — FK defined in custom SQL
    type: varchar('type', { length: 50 }).notNull(),
    ...createdAtOnly,
  },
  (table) => [
    unique('uq_notification_mute').on(table.userId, table.type),
    index('idx_notification_mutes_user').on(table.userId),
  ]
);

export type NotificationMute = typeof notificationMutes.$inferSelect;
export type NewNotificationMute = typeof notificationMutes.$inferInsert;

/**
 * Chess Openings — master data for chess opening families.
 *
 * @description
 * Stores chess opening families (e.g., French Defense, Sicilian Defense) with their
 * representative PGN move sequences and resulting FEN positions. Used as topicKey
 * source for topic_posts with topicType='opening'.
 *
 * @design Master data, not user-generated content
 *
 * This table is seeded via migration/script and managed by admins only.
 * Users cannot create, modify, or delete openings. RLS allows public reads
 * but restricts writes to the service role.
 *
 * @design FEN derived from PGN at seed time
 *
 * The `fen` column stores the board state after executing the `pgn` moves.
 * This is computed at seed time using chess.js (via @blindfold-chess/features/chess-core)
 * to avoid runtime computation.
 *
 * @design slug as topicKey
 *
 * The `slug` column serves as the `topicKey` value when `topicType='opening'`,
 * following the same pattern as other topic types. It appears in URLs
 * (e.g., /topics/openings/french-defense).
 *
 * @design Flat URL slugs — no hierarchical paths
 *
 * Although parentSlug models a tree, URLs remain flat (/openings/kings-gambit-declined,
 * not /openings/kings-gambit/declined). The slug is used as topicKey in topicPosts and
 * as answerValue in userInterviewAnswers; hierarchical paths would require reverse-mapping
 * logic with no SEO or UX benefit. Hierarchy is expressed in the UI (breadcrumbs) instead.
 */
