// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — moderation.
//
// Moderation event log, content reports, rate-limit event log, and the
// broader user activity log. The moderation log is append-only (no
// `updated_at`); the table TSDoc below carries the design.
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type {
  ReportReason,
  ReportSnapshot,
  ReportStatus,
  ReportTargetType,
} from '@/lib/moderation/reports/types';

import { createdAtOnly } from './columns';

/**
 * Moderation Actions — append-only audit log of admin operations.
 *
 * @design Event log with materialized state, not pure event sourcing
 *
 * The moderation system keeps two sources, the pattern used by Discourse,
 * GitLab, Mastodon and Lichess: a state flag on `profiles` (`bannedAt`) for
 * O(1) status checks — every Server Action calls `isUserBanned()`
 * (`lib/moderation/ban.ts`), so replaying events for that would be
 * prohibitively expensive — and this table as the immutable trail recording
 * who acted, on what, why and when. Corrections are new events (`unban`
 * after `ban`), never updates; hence no `updated_at`.
 *
 * @design Polymorphic target, varchar action, JSONB metadata
 *
 * `target_type` + `target_id` follow the `topicPosts.topicType + topicKey`
 * pattern so new moderation targets need no schema change; `action` is
 * varchar rather than a pgEnum to avoid ALTER TYPE migrations for new action
 * types; `metadata` holds action-specific context (deleted content, previous
 * values) instead of dedicated `previous_value` / `new_value` columns.
 * `reason` is the human-readable justification (for a ban it replaced the
 * former `profiles.ban_reason`); `ip_address` is kept for forensics. The
 * `actor_id` → `auth.users` FK is defined in `drizzle/supabase/` SQL.
 *
 * Reading it: "is the user banned?" is `profiles.bannedAt IS NOT NULL`;
 * "why?" is the latest row with `action = 'ban'` for the target; the full
 * history is every row for the target ordered by `created_at`.
 *
 * A ban cancels the user's Stripe subscription immediately: `banUser` calls
 * `cancelAllActiveSubscriptions` after the ban has committed, and a Stripe
 * failure keeps the ban and reports `bannedButSubscriptionNotCanceled` to
 * the operator instead of rolling back. Unban does not restore the plan. The
 * ordering rationale is in the `banUser` TSDoc.
 */
export const moderationActions = pgTable(
  'moderation_actions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').notNull(), // references auth.users — FK defined in custom SQL
    action: varchar('action', { length: 50 }).notNull(),
    targetType: varchar('target_type', { length: 50 }).notNull(),
    targetId: uuid('target_id').notNull(),
    reason: text('reason'),
    metadata: jsonb('metadata').default({}),
    ipAddress: varchar('ip_address', { length: 45 }),
    ...createdAtOnly,
  },
  (table) => [
    index('idx_moderation_actions_actor').on(table.actorId),
    index('idx_moderation_actions_target').on(table.targetType, table.targetId),
    index('idx_moderation_actions_action').on(table.action),
    index('idx_moderation_actions_created').on(table.createdAt),
  ]
);

export type ModerationAction = typeof moderationActions.$inferSelect;
export type NewModerationAction = typeof moderationActions.$inferInsert;

/**
 * Content Reports (通報) — members' reports of other members' content or
 * profiles, and the moderators' decision on each.
 *
 * @design A state table beside the audit log, not rows in it
 *
 * The same two-source pattern as `profiles.bannedAt` + `moderation_actions`:
 * this table holds each report's current state (`open` / `actioned` /
 * `dismissed`) so the queue can ask "what is still open?" from an index, and
 * the moderator's decision is also appended to `moderation_actions` as
 * `resolve_report` / `dismiss_report` (target = the reported content,
 * `metadata.reportIds` = the reports it closed). Reports are not written to
 * `moderation_actions` themselves: that log is the moderators' operations and
 * append-only, while a report is a member's claim whose state has to change.
 *
 * @design Polymorphic target, varchar vocabularies
 *
 * `target_type` + `target_id` follow `moderation_actions`, `likes` and
 * `topic_posts`, so a new reportable target needs no schema change (rejected:
 * one table per target type); `target_type`, `reason` and `status` are
 * varchar rather than pgEnum for the same reason, with their closed lists in
 * `@/lib/moderation/reports/types`. Only targets the moderators can act on
 * are reportable (see `REPORT_TARGET_TYPES`), so no member can report
 * something nobody can remove.
 *
 * @design Resolved per target, not per report
 *
 * A moderator decides what to do with a piece of content, not with each
 * report about it. Resolving closes only the reviewed report IDs under a
 * per-target claim; the queue shows one row per target.
 *
 * @design One report per reporter per content version
 *
 * The unique constraint is (reporter, target, `content_hash`), where the hash
 * is of the snapshot taken at report time. Mass-reporting the same thing
 * cannot inflate the count, and a dismissed report cannot be re-filed against
 * unchanged content. Posts and profiles keep their id when edited, though, so
 * a constraint on the id alone would make a replacement violation posted
 * after a dismissal unreportable; once the content changes, the hash changes
 * and the member can report it again (which spends their daily allowance).
 *
 * @design Why reports never hide content by themselves
 *
 * No count of reports hides or removes anything: a threshold would let a
 * group of members take down someone else's post by reporting it together.
 * There is a single moderator and the volume is small, so a person decides.
 * Abuse is bounded instead: 20 new reports per member per 24 hours (counted
 * under a per-reporter advisory lock in the same transaction as the insert,
 * because the generic `checkRateLimit` counts and records in separate
 * statements and concurrent calls can overshoot it), a separate hourly limit
 * on every request including invalid and duplicate ones, confirmed and
 * unbanned accounts only, never one's own content, and the reporter's past
 * outcomes (actioned / dismissed counts) on the admin screen so serial false
 * reporters can be found and banned. The reported author is never told who
 * reported them.
 *
 * @design The snapshot
 *
 * `content_snapshot` is a copy of the reported content at report time
 * (`ReportSnapshot`), so the moderator can see what was reported after the
 * author edits or deletes it. Images are referenced by storage path only and
 * not preserved. Profiles and arbitrary text may identify people; clearing
 * account FKs does not anonymize snapshots. See `ReportSnapshot` and the
 * runbook for evidence erasure.
 *
 * @design Survives account deletion, clears only account FKs
 *
 * `reporter_id`, `target_author_id` and `resolved_by` reference `auth.users`
 * with `ON DELETE SET NULL` (defined in `drizzle/supabase/`): a report is a
 * moderation record and stays, like `moderation_actions`; only its link to
 * the deleted account FK goes; the target ID and evidence remain. No client role has privileges on the table; only
 * the server's Drizzle connection reads and writes it.
 */
export const contentReports = pgTable(
  'content_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reporterId: uuid('reporter_id'), // references auth.users ON DELETE SET NULL — FK defined in custom SQL
    targetType: varchar('target_type', { length: 50 }).$type<ReportTargetType>().notNull(),
    targetId: uuid('target_id').notNull(),
    /** The reported content's author at report time; for a `user` target, that user. */
    targetAuthorId: uuid('target_author_id'), // references auth.users ON DELETE SET NULL
    reason: varchar('reason', { length: 30 }).$type<ReportReason>().notNull(),
    details: text('details'),
    // The default is a plain value, as on the other jsonb columns, not a
    // `sql` template: column definitions run when the module is imported, and
    // tests that mock `drizzle-orm` without `sql` still import this schema.
    // drizzle-kit renders it as the same `'{}'::jsonb`. The cast is because
    // `{}` is not a complete `ReportSnapshot`; the application never relies on
    // the default, since every insert supplies the snapshot it hashes.
    contentSnapshot: jsonb('content_snapshot')
      .$type<ReportSnapshot>()
      .notNull()
      .default({} as ReportSnapshot),
    /** SHA-256 (hex) of the snapshot with its keys in a fixed order; part of the unique constraint. */
    contentHash: varchar('content_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 20 }).$type<ReportStatus>().notNull().default('open'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by'), // references auth.users ON DELETE SET NULL
    /** When the moderators' digest email first counted this report. */
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    /** When the digest reminded the moderators that this report was still open. */
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    ...createdAtOnly,
  },
  (table) => [
    // Same reporter, same target, same content: at most one report. Content
    // the author has since changed hashes differently and can be reported again.
    unique('uq_content_report_reporter_target_content').on(
      table.reporterId,
      table.targetType,
      table.targetId,
      table.contentHash
    ),
    check('content_reports_chk_status', sql`${table.status} IN ('open', 'actioned', 'dismissed')`),
    check(
      'content_reports_chk_resolved_at_with_status',
      sql`(${table.status} = 'open') = (${table.resolvedAt} IS NULL)`
    ),
    index('idx_content_reports_status_created').on(table.status, table.createdAt),
    index('idx_content_reports_target').on(table.targetType, table.targetId),
    index('idx_content_reports_reporter').on(table.reporterId),
    index('idx_content_reports_target_author').on(table.targetAuthorId),
  ]
);

export type ContentReport = typeof contentReports.$inferSelect;
export type NewContentReport = typeof contentReports.$inferInsert;

/**
 * Rate Limit Events — event log for user action throttling, counted over a trailing window.
 *
 * @description
 * Records each rate-limited action performed by a user. The `checkRateLimit` function
 * counts events within a time window to decide whether to allow or reject new actions.
 *
 * @design PostgreSQL-based, not Redis (see Issue #18)
 *
 * This project already uses PostgreSQL (Supabase) and has no Redis dependency.
 * Adding Redis solely for rate limiting would increase infrastructure complexity
 * disproportionately to the traffic level of this application. PostgreSQL with
 * proper indexing handles the expected load well.
 *
 * @design No cleanup mechanism (YAGNI)
 *
 * Old events are not automatically deleted. A cleanup job (e.g., pg_cron) can be
 * added later if the table grows to a problematic size.
 */
export const rateLimitEvents = pgTable(
  'rate_limit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    ...createdAtOnly,
  },
  (table) => [index('idx_rate_limit_events_lookup').on(table.userId, table.action, table.createdAt)]
);

export type RateLimitEvent = typeof rateLimitEvents.$inferSelect;
export type NewRateLimitEvent = typeof rateLimitEvents.$inferInsert;

/**
 * Rate Limit Key Events — event log for non-user-keyed throttling, counted over a trailing window.
 *
 * @description
 * Mirrors `rate_limit_events` but keyed by a string `subject_key` instead of a
 * user UUID. Used for unauthenticated endpoints (sign-in, sign-up, password
 * reset, contact form, email resend) where the limiter key is derived from
 * the client IP (`ip:<ip>`) or a hashed email (`email:<sha256-hex>`).
 *
 * @design Separate table rather than polymorphic column on rate_limit_events
 *
 * `rate_limit_events.user_id` is `uuid NOT NULL` with a foreign key to
 * `auth.users(id) ON DELETE CASCADE`. Repurposing it for a free-form string
 * would require dropping that FK and widening the type. A parallel table is
 * both safer (keeps existing user-keyed limits untouched) and more honest
 * (no FK pretense on keys like `ip:1.2.3.4`).
 *
 * @design No FK, server-side writes only
 *
 * There is no user or auth relation to enforce. The table is written only by
 * server-side Drizzle (pooler role, BYPASSRLS). RLS + FORCE with no policies
 * denies all client access; grants are REVOKEd from `authenticated` / `anon`.
 */
export const rateLimitKeyEvents = pgTable(
  'rate_limit_key_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subjectKey: varchar('subject_key', { length: 255 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    ...createdAtOnly,
  },
  (table) => [
    index('idx_rate_limit_key_events_lookup').on(table.subjectKey, table.action, table.createdAt),
  ]
);

export type RateLimitKeyEvent = typeof rateLimitKeyEvents.$inferSelect;
export type NewRateLimitKeyEvent = typeof rateLimitKeyEvents.$inferInsert;

/**
 * User Activity Log — immutable event log for user actions.
 *
 * @design Follows the same immutable event log pattern as `moderation_actions`
 *
 * Tracks user-initiated actions (post creation/deletion, likes, follows, blocks,
 * profile edits, logins) for analytics and admin visibility. Append-only — no
 * UPDATE or DELETE RLS policies.
 *
 * @design What earns a row here — prefer events NOT derivable from domain tables
 *
 * The genuine reason this table exists is to preserve facts the domain tables
 * cannot reproduce on their own:
 *   - Toggle-offs: `unlike`, unfollow. `likes` / `userFollows` are current-state
 *     only (no soft delete) — once toggled off, the row is physically gone, so
 *     "user liked then un-liked" survives ONLY here.
 *   - Ephemeral auth events: `logout`, login frequency, `change_password`.
 *     `auth.users` keeps only the latest sign-in; the sequence lives only here.
 * For soft-deleted UGC (games, chunks, posts, repertoires, positions, interview —
 * all carry `deletedAt`), the create/publish/edit/delete actions are fully
 * reconstructable from the entity table itself, so logging them here is REDUNDANT
 * denormalization whose only payoff is the unified `/admin/activity-log` timeline
 * (one read surface instead of an N-table UNION). That is a legitimate ergonomics
 * choice, not a data-preservation need — decide per action which one you're buying.
 * Note also: `logActivityEvent` is fire-and-forget (errors swallowed), so this is
 * NOT a trustworthy audit trail. Moderator-actor auditing lives in `moderation_actions`.
 *
 * @design Polymorphic target_type + target_id
 *
 * Consistent with `moderation_actions` and `topicPosts.topicType + topicKey`.
 * target_type/target_id are optional because some actions (e.g., login, profile edit)
 * don't have an external target entity.
 *
 * @design action is varchar, not pgEnum
 *
 * New action types will be added incrementally. Using varchar avoids requiring
 * an ALTER TYPE migration for each new action.
 *
 * @design metadata (JSONB) for flexible context
 *
 * Stores action-specific data (e.g., topic key for post creation, changed fields
 * for profile edits). Extensible without schema changes.
 *
 * @design No updated_at — activity logs are immutable
 *
 * Records are append-only. No UPDATE or DELETE RLS policies are defined.
 *
 * @design FKs managed in custom SQL
 *
 * `userId` → `auth.users` is defined in Supabase-side SQL (not Drizzle references),
 * following the same pattern as `profiles.id`.
 */
export const userActivityLog = pgTable(
  'user_activity_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(), // references auth.users — FK defined in custom SQL
    action: varchar('action', { length: 50 }).notNull(),
    targetType: varchar('target_type', { length: 50 }),
    targetId: uuid('target_id'),
    metadata: jsonb('metadata').default({}),
    ...createdAtOnly,
  },
  (table) => [
    index('idx_user_activity_log_user').on(table.userId),
    index('idx_user_activity_log_action').on(table.action),
    index('idx_user_activity_log_target').on(table.targetType, table.targetId),
    index('idx_user_activity_log_created').on(table.createdAt),
  ]
);

export type UserActivityLog = typeof userActivityLog.$inferSelect;
export type NewUserActivityLog = typeof userActivityLog.$inferInsert;

/** Exclusive ownership of a target while a moderator applies a resolution. */
export const reportResolutionClaims = pgTable('report_resolution_claims', {
  targetKey: text('target_key').primaryKey(),
  token: uuid('token').defaultRandom().notNull(),
  ...createdAtOnly,
});

/**
 * Durable, private notification payloads; retries reuse the same delivery ID.
 *
 * `payload` holds the email exactly as it is handed to Resend (`from`, `to`,
 * `subject`, `html`) and, on batches written since the digest began counting
 * blocks, `blocks`: how many new blocks between members this batch counted,
 * and the upper bound (`countedUntil`, an ISO timestamp from
 * `Date#toISOString`) of the `user_blocks.created_at` window it counted them
 * in. The next batch starts its window at the latest `countedUntil`, which is
 * what keeps a block from being counted twice. The key is optional because
 * older rows lack it; it is a change to the TypeScript type of a `jsonb`
 * column only, so the table itself is unchanged.
 */
export const reportNotificationBatches = pgTable(
  'report_notification_batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    payload: jsonb('payload')
      .$type<{
        from: string;
        to: string;
        subject: string;
        html: string;
        blocks?: { count: number; countedUntil: string };
      }>()
      .notNull(),
    newReportIds: jsonb('new_report_ids').$type<string[]>().notNull(),
    reminderReportIds: jsonb('reminder_report_ids').$type<string[]>().notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    ...createdAtOnly,
  },
  (table) => [
    index('idx_report_notification_batches_pending')
      .on(table.createdAt)
      .where(sql`${table.sentAt} IS NULL`),
  ]
);

/**
 * Text Check Usage — how much of each day's budget for the text content check
 * has been spent, one row per UTC calendar day.
 *
 * @description
 * `units` counts the text units sent to the content check service that day
 * (one unit per 1,000 characters of a text, rounded up). The daily limit is
 * 6,666 units: at $0.15 per 1,000 units that stays under $1.00 a day.
 * `half_notified_at` / `exhausted_notified_at` record when the day's
 * "half the budget is spent" and "the budget is spent" notices were dealt
 * with, so each is handled at most once per day: the time the email was
 * accepted for delivery, or, when no recipient, sender or API key is
 * configured, the time the notice was given up for the day. `null` means not
 * yet handled, and the next reservation tries again.
 *
 * @design Reserve before calling, in one UPDATE
 * A caller reserves the units of the text it is about to send before it calls
 * the service. The day's row is first created with
 * `INSERT ... ON CONFLICT (day) DO NOTHING`; the reservation itself is then a
 * single `UPDATE` of that row that adds the units only while the total stays
 * within the limit (`units + n <= limit` in its `WHERE`). A reservation that
 * would cross the limit matches no row, and the caller does not call the
 * service at all. The limit therefore means "never start a call that would
 * exceed it", not "stop once it has been exceeded", and since the `UPDATE`
 * is atomic, two cron runs that overlap cannot together exceed it. Only the
 * post-text cron checks texts (writing a post does not), so overlapping cron
 * runs are the only concurrent callers.
 *
 * @design A dedicated table, not `rate_limit_events`
 * `rate_limit_events.user_id` is required, and the periodic job that checks
 * posts acts for no user; and that table counts one row per event, while one
 * check costs a variable number of units. Capping only the number of texts
 * per run was also rejected: at the worst case it comes to about $1.08 a
 * day, over the $1.00 the limit is meant to hold.
 *
 * @design Server-side only
 * Read and written only by server-side Drizzle (pooler role, BYPASSRLS).
 * RLS + FORCE with no policies denies all client access; grants are REVOKEd
 * from `authenticated` / `anon`.
 */
export const textCheckUsage = pgTable('text_check_usage', {
  day: date('day').primaryKey(),
  units: integer('units').notNull().default(0),
  halfNotifiedAt: timestamp('half_notified_at', { withTimezone: true }),
  exhaustedNotifiedAt: timestamp('exhausted_notified_at', { withTimezone: true }),
});

export type TextCheckUsage = typeof textCheckUsage.$inferSelect;
export type NewTextCheckUsage = typeof textCheckUsage.$inferInsert;
