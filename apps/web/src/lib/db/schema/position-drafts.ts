// Per-domain schema slice — position drafts.
//
// `position_drafts`: a member's unpublished, in-progress memory or puzzle
// position, saved on the server so it can be resumed later or on another
// device. Publishing turns a draft into a `positions` row and removes the
// draft.
import { index, integer, jsonb, pgTable, uuid, varchar } from 'drizzle-orm/pg-core';

import type { PositionKind } from '@/lib/positions/kind';

import { timestamps } from './columns';

/**
 * Position Drafts — unpublished authoring work on a memory or puzzle position.
 *
 * @description
 * One row per draft. The editor's state is stored as a versioned JSON payload
 * rather than as columns, because an unfinished draft has none of the
 * guarantees a published position has: it may lack a title, carry a FEN that
 * has not been validated yet, or (for a puzzle) have no solution.
 *
 * @design naming
 * In this feature "draft" means exactly this: content saved on the server
 * that the member has not yet published. Other things in the codebase that
 * look similar use other words, so one word never names two things:
 * - a repertoire (型) still being built is `repertoires.status = 'building'`,
 *   a state of the published row itself, not a draft;
 * - a chunk with `status = 'draft'` is shown in the UI as "open for
 *   suggestions", which is a public lifecycle state, not private work;
 * - the sessionStorage value that carries editor state from one screen to the
 *   next is a hand-off slot, and the localStorage copy kept when a save fails
 *   is a pending save.
 *
 * @design separate table, unlike repertoires.status = 'building'
 * Drafts live here instead of as a status column on `positions`, because:
 * - `positions` and its related tables (tags, chunks, themes) are read as a
 *   public catalog everywhere. A status column would need an exclusion
 *   predicate on every read path, and a missed one leaks unpublished work.
 * - Creating a `positions` row has side effects — a feed item, notifications
 *   and rank evaluation. A draft must trigger none of them until published.
 * - Work in progress does not satisfy the invariants of a `positions` row
 *   (title NOT NULL, a validated FEN, a solution for a puzzle).
 * - The same row could not represent "published, with an edit in progress".
 * Repertoires can keep their in-progress state on the row because an
 * unfinished course still satisfies every invariant of the row; positions
 * cannot.
 *
 * @design scope = new submissions only
 * A draft is only ever for a position that has not been published yet. An
 * edit of a published position is not saved as a draft: approving an edit
 * request adds tags to the position without changing `positions.updated_at`,
 * so publishing an older edit draft by replacing the position's tags would
 * silently drop the tags approved in between. Supporting edits would need the
 * draft to keep the content it started from as a base and apply tags as a
 * diff against it, not as a replacement.
 *
 * @design private, server-only, deleted with the account
 * Only its author ever sees a draft. No client role can read the table (RLS
 * on and forced, with no policy; no privilege granted — `drizzle/supabase/`),
 * and every read and write filters on both `id` and `user_id`, so another
 * member's id behaves exactly like a missing one and never reveals that the
 * draft exists. `user_id` → `auth.users` is `ON DELETE CASCADE`, defined in
 * custom SQL like the other auth FKs: nobody else has a use for the work once
 * the author is gone (contrast `positions`, a public catalog, which is
 * anonymised with SET NULL). Account deletion removes the rows immediately
 * (`cleanUpDeletedAccount`); the cascade covers the purge.
 */
export const positionDrafts = pgTable(
  'position_drafts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(), // references auth.users — FK defined in custom SQL
    /**
     * `'memory' | 'puzzle'` — the `positions.type` this draft becomes when
     * published. varchar rather than a pgEnum, like `positions.type`, so a new
     * kind needs no ALTER TYPE migration.
     */
    kind: varchar('kind', { length: 20 }).$type<PositionKind>().notNull(),
    /** The version of the payload's shape the row was written with. */
    payloadVersion: integer('payload_version').notNull(),
    /**
     * The editor's state, in the shape named by `payload_version`.
     *
     * @design typed `unknown`; never deleted for being unreadable
     * The column is deliberately `unknown`: every read must go through the
     * payload reader, which upgrades older versions to the current shape with
     * a migration function. A row the reader cannot understand — a version
     * newer than this build knows, or a malformed value — is kept and listed
     * as a draft that cannot be opened, never deleted. Unlike a sessionStorage
     * hand-off slot, which is simply discarded when it is broken, this is the
     * member's own work, and an older app build still in use may meet a row
     * written by a newer one.
     */
    payload: jsonb('payload').$type<unknown>().notNull(),
    /**
     * Optimistic-lock counter, incremented on every save.
     *
     * @design integer revision, not updated_at
     * A save is `UPDATE … WHERE id = $id AND user_id = $user AND revision =
     * $base`. When no row matches, another device saved first; the save is
     * reported as a conflict (HTTP 409 for the mobile API) and the member
     * chooses which version to keep. Comparing `updated_at` instead is
     * unreliable — Postgres stores microseconds and a JS `Date` holds
     * milliseconds, so a value read and sent back never compares equal — and
     * last-write-wins would silently discard work done on another device.
     */
    revision: integer('revision').notNull().default(1),
    ...timestamps,
  },
  (table) => [
    // The member's draft list: their own rows, most recently edited first.
    index('idx_position_drafts_user_updated').on(table.userId, table.updatedAt.desc()),
  ]
);

export type PositionDraftRecord = typeof positionDrafts.$inferSelect;
export type NewPositionDraftRecord = typeof positionDrafts.$inferInsert;
