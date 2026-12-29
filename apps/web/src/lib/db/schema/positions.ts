// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — positions.
//
// Practice positions, position tags, the position edit-request workflow, and
// the position ↔ chunk and position ↔ glossary-theme join tables. The chunks
// domain itself (chunks, chunk_edit_requests, chunk_feedback_topics) lives in
// ./chunks since 2026-07-04. Cross-imports `tags` from ./articles
// (positionTags), `chunks` from ./chunks (positionChunks), and `glossaryTerms`
// from ./glossary (positionThemes) — all `references()` clauses survive the
// split because Drizzle resolves them at runtime.
import { type SQL, sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { tags } from './articles';
import { chunks } from './chunks';
import { createdAtOnly, softDeleteTimestamp, timestamps } from './columns';
import { glossaryTerms } from './glossary';

/**
 * Positions — user-submitted chess positions for various practice modules.
 *
 * @description
 * A generic table that holds user-submitted chess positions.
 * Used across multiple practice modules: position-memory, puzzles,
 * and future modules that need a stored FEN with metadata.
 *
 * @design No uniqueness constraint on FEN
 * The same FEN may appear in multiple rows with different titles and
 * descriptions — each is treated as a distinct problem.
 *
 * @design `updated_at` is present — positions are editable UGC
 * `positions` supports editing and exposes `updatedAt`, which is refreshed
 * automatically by Drizzle via `.$onUpdateFn(() => new Date())` (see the
 * file-level `@design updated_at update policy` note).
 *
 * Immutability in this schema is reserved for:
 * - Append-only audit / history tables: `moderation_actions`,
 *   `user_activity_log`, `user_ranks`, `user_achievements`, `exp_events`
 * - Infrequently-mutated master data: `ranks`, `achievements`
 *
 * Junction tables (e.g. `position_tags`) also omit `updated_at` by
 * convention since they carry no meaningful attribute.
 *
 * Only user-authored content tables (`positions`, `chunks`) accept edits
 * and expose `updated_at`.
 *
 * @design `type` is varchar (not a pgEnum)
 * Follows the existing `topicType` pattern. New type values (e.g. 'puzzle',
 * 'sequence') can be added without ALTER TYPE migrations.
 *
 * @design FKs managed in custom SQL
 * `userId` → `auth.users` is defined in Supabase-side SQL, not Drizzle
 * references, following the same pattern as `profiles.id` and
 * `topicPosts.userId`.
 *
 * @design Logical deletion
 * `deletedAt` enables soft-delete. Rows with a non-null `deletedAt` are
 * treated as 404 by the application layer.
 */
export const positions = pgTable(
  'positions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Nullable: positions are a public catalog, so author deletion anonymises
    // (FK ON DELETE SET NULL) rather than cascading the row away — mirrors
    // `games.author_id` / `chunks.user_id`. The app renders NULL as
    // "(deleted user)". FK defined in custom SQL.
    userId: uuid('user_id'), // references auth.users — FK defined in custom SQL
    type: varchar('type', { length: 50 }).notNull(), // 'memory', 'puzzle', 'sequence', etc.
    fen: varchar('fen', { length: 100 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    /**
     * @design Fork lineage (GitHub-style fork)
     * Points at the original `positions.id` this row was forked from.
     * NULL for original (non-fork) submissions. No FK constraint here — the
     * parent row may be physically deleted later, and we deliberately allow
     * orphan pointers so the lineage stamp survives. The application layer
     * resolves NULL / not-found / soft-deleted parents as "(deleted)".
     */
    forkedFromId: uuid('forked_from_id'),
    /**
     * @design Fork-disable lock (timestamp-as-flag)
     * NULL = forks allowed; NOT NULL = forks are denied at try-time and the
     * timestamp records when the lock was applied. The lock is permanent by
     * design: a row that was ever locked stays locked even if the author's
     * paid-plan privilege later lapses. Only the "set / unset" UI is gated by
     * plan status — the fork-attempt path checks this column alone, so plan
     * lapse does not silently re-open previously locked rows.
     */
    forksDisabledAt: timestamp('forks_disabled_at', { withTimezone: true }),

    // --- Text check of what the author wrote ---
    /**
     * The SHA-256 (lowercase hex) of the text the text check last judged,
     * `problemTextSql()` (`./puzzles`): the title, the description and,
     * of a puzzle, the notes on the solution's moves. `content_check_verdict` is what it found
     * (`'passed'` or `'flagged'`). Same types and meaning as the `chunks`
     * columns of the same names. A problem's text counts as checked only when
     * `problemTextPassedSql()` holds. Both `null` means never checked.
     *
     * @design The verdict is bound to the text it was made for
     * No write path resets these columns. After an edit of the title, the
     * description or a note the hash no longer matches, and the problem is
     * unchecked on its own until the new text is judged.
     *
     * @design Never sent to visitors
     * The verdict and the categories are a classifier's judgement about a
     * member's writing, kept for the moderators. Public pages select
     * {@link PUBLIC_POSITION_COLUMNS}, which leaves all four columns out.
     */
    contentCheckHash: varchar('content_check_hash', { length: 64 }),
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the problem for
     * (`TextCheckCategory` names, e.g. `INSULTS`), for the moderator who
     * decides about it. Written with the verdict, with a value only for
     * `'flagged'`.
     */
    contentCheckCategories: text('content_check_categories').array(),
    /**
     * When the text check last failed to judge this problem; `null` when it
     * has not failed since its last verdict. The check skips the row for
     * `TEXT_CHECK_RETRY_AFTER_HOURS` after a failure, so a text the service
     * keeps rejecting does not stay at the head of the queue.
     */
    contentCheckFailedAt: timestamp('content_check_failed_at', { withTimezone: true }),
    ...softDeleteTimestamp,
    ...timestamps,
  },
  (table) => [
    index('idx_positions_user').on(table.userId),
    // Composite partial index for the public positions list, which filters by
    // `type` and orders by `created_at DESC` while excluding soft-deleted rows.
    // Replaces the former single-column `idx_positions_type` (dropped in the
    // same migration) because Postgres could not use it for the ORDER BY.
    index('idx_positions_type_created_at')
      .on(table.type, table.createdAt.desc())
      .where(sql`deleted_at IS NULL`),
    // The admin dashboard's UGC aggregation: a `created_at` range with
    // `deleted_at IS NULL`, bucketed per day. `idx_positions_type_created_at`
    // cannot serve it — that index leads on `type`, which the aggregation does
    // not constrain. Partial for the same reason it is: every read of this
    // table excludes soft-deleted rows.
    index('idx_positions_created_at')
      .on(table.createdAt)
      .where(sql`deleted_at IS NULL`),
    // Reverse lookup: "show forks of this position". Partial, so the index
    // only carries rows that actually have a parent (NULL is the common case).
    index('idx_positions_forked_from')
      .on(table.forkedFromId)
      .where(sql`forked_from_id IS NOT NULL`),
    check(
      'positions_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type Position = typeof positions.$inferSelect;
export type NewPosition = typeof positions.$inferInsert;

/**
 * The `positions` columns a page may read: every column but the text check's
 * own (`content_check_*`). A query whose positions are shown to anyone
 * selects these, never the whole table.
 *
 * @design The check's columns never reach a visitor
 * The pages hand the positions they read to Client Components, and everything
 * handed over is serialized into the page's payload, where any visitor can
 * read it whether or not it is drawn. The verdict is a classifier's judgement
 * about a member's writing, kept for the moderators.
 *
 * Listed one by one rather than taken from the table minus the check's, so a
 * column added to `positions` later stays private until someone decides here
 * that visitors may have it.
 */
export const PUBLIC_POSITION_COLUMNS = {
  id: positions.id,
  userId: positions.userId,
  type: positions.type,
  fen: positions.fen,
  title: positions.title,
  description: positions.description,
  forkedFromId: positions.forkedFromId,
  forksDisabledAt: positions.forksDisabledAt,
  deletedAt: positions.deletedAt,
  createdAt: positions.createdAt,
  updatedAt: positions.updatedAt,
} as const;

/** The text check's own columns, by their name prefix so that a new one is covered. */
type PositionCheckColumn = Extract<keyof Position, `contentCheck${string}`>;

/**
 * A position as {@link PUBLIC_POSITION_COLUMNS} selects it, the only shape
 * that may be handed to a Client Component. The check's columns are declared
 * as absent, not merely left out: TypeScript accepts an object with extra
 * properties, so without that a whole {@link Position} would still pass as
 * one of these and take the verdict with it.
 */
export type PublicPosition = Pick<Position, keyof typeof PUBLIC_POSITION_COLUMNS> & {
  [Column in PositionCheckColumn]?: never;
};

// Position Tags (junction table)
export const positionTags = pgTable(
  'position_tags',
  {
    positionId: uuid('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    unique('uq_position_tag').on(table.positionId, table.tagId),
    // Secondary index on `tag_id` for reverse lookups ("positions with tag X").
    // The uq_position_tag UNIQUE already covers position_id → tag_id, so no
    // dedicated index on position_id is needed.
    index('idx_position_tags_tag').on(table.tagId),
  ]
);

export type PositionTag = typeof positionTags.$inferSelect;
export type NewPositionTag = typeof positionTags.$inferInsert;

/**
 * Position Chunks — junction between memory-type positions and the chunks
 * (piece-coordination patterns) that appear in them.
 *
 * @design catalog-problem association
 * Links memory-type positions to the chunks they contain. A single position
 * may reference multiple chunks (e.g. a board that contains both a
 * fianchetto and a rook battery), and a single chunk may be referenced by
 * many positions. This is the many-to-many table that connects the two.
 *
 * @design created_at present (unlike position_tags)
 * Unlike `position_tags`, this junction carries a `created_at` column. The
 * UGC workflow means users attach chunks to their positions over time
 * rather than all at once, and the attach timestamp is useful for audit
 * trails and for ordering attachments in the UI.
 *
 * @design no display_order
 * A `display_order` column was deliberately omitted. It was debated during
 * design review: the rejected shape was `NOT NULL DEFAULT 0` with no
 * uniqueness constraint, which produces non-deterministic ordering in
 * practice and is YAGNI for the current feature set. Order callers by
 * `created_at` or sort on the application side. A real ordering column can
 * be added later if an actual UX need appears.
 *
 * @design ON DELETE RESTRICT on chunk_id
 * `chunks` uses logical delete (`deletedAt`) as its primary deprecation
 * mechanism, so in normal operation the RESTRICT on `chunk_id` never
 * fires. The RESTRICT exists to intentionally block physical deletes
 * (which are service-role-only) against a chunk that still has junction
 * rows — deleting a referenced chunk requires an explicit cleanup step.
 *
 * Junction tables have no `updated_at` by convention (see the file-level
 * `@design updated_at update policy` note on `positions`).
 */
export const positionChunks = pgTable(
  'position_chunks',
  {
    positionId: uuid('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    chunkId: uuid('chunk_id')
      .notNull()
      .references(() => chunks.id, { onDelete: 'restrict' }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    // Records who attached the chunk to the position. NULL means the
    // attachment was made by an admin batch / service role rather than an
    // end user. Preserved across user hard-deletes (SET NULL) so the
    // junction row itself isn't broken.
    attachedByUserId: uuid('attached_by_user_id'),
    ...createdAtOnly,
  },
  (table) => [
    primaryKey({ columns: [table.positionId, table.chunkId] }),
    // Reverse lookup index: "positions linking to chunk X".
    index('idx_position_chunks_chunk').on(table.chunkId),
  ]
);

export type PositionChunk = typeof positionChunks.$inferSelect;
export type NewPositionChunk = typeof positionChunks.$inferInsert;

/**
 * Position Edit Requests — Qiita-style suggestions for which tags (themes
 * and chunks) a position (memory / puzzle) should link to, from users other
 * than the position's owner.
 *
 * @description
 * A position's tags — curated glossary themes (`position_themes`) and UGC
 * chunks (`position_chunks`) — are maintained by the owner, but other
 * players often spot a pattern the owner missed ("this board also contains
 * a fianchetto"). This table lets a non-owner propose *additional* tags of
 * either kind; the owner reviews and either accepts (the new tags are
 * inserted via `insertPositionTags` in the same transaction) or rejects.
 * Proposers can withdraw their own pending requests.
 *
 * @design scope = tag links only
 * Unlike `chunk_edit_requests` (which proposes scalar title / description
 * edits), a position edit request carries only proposed tag IDs
 * (`proposed_theme_ids`, `proposed_chunk_ids`). Title / description / FEN /
 * puzzle solution are intentionally out of scope.
 *
 * @design proposed_*_ids are additive, not an absolute snapshot
 * Each array holds only the IDs the proposer wants to **add**; a proposal
 * can never remove an existing link. Accepting therefore inserts the
 * proposed IDs that aren't already linked and touches nothing else, so an
 * accept can never revert an owner edit made after the proposal was
 * submitted (the failure mode of the absolute-snapshot design this
 * replaced), and an empty array is a safe no-op rather than "unlink
 * everything". Not inserting over existing rows also preserves each
 * junction row's original `attached_by_user_id` instead of re-attributing
 * it to the accepting owner. Tag validity (theme `is_theme = true`; chunk
 * existence, published, non-deleted) cannot live in a CHECK constraint over
 * a jsonb array, so it is re-asserted at the application layer both at
 * submit time and again immediately before the accept-time insert.
 *
 * @design no draft gating
 * Positions have no draft / published lifecycle, so — unlike the chunk
 * variant — submissions and accept / reject are allowed against any
 * non-deleted position. The only gate is `positions.deleted_at`.
 *
 * @design proposer_id / resolver_id nullable + ON DELETE SET NULL
 * Mirrors `chunk_edit_requests`: a hard-deleted proposer / resolver leaves
 * the request intact with the id nulled out so the owner's audit trail
 * survives ("(deleted user)"). FKs defined in custom Supabase SQL.
 *
 * @design positionId ON DELETE CASCADE
 * Edit requests are 1:N to a position and have no value without it; a
 * physical position delete (service-role only) takes its requests with it.
 */
export const positionEditRequests = pgTable(
  'position_edit_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    positionId: uuid('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL),
    // following the same pattern as `chunk_edit_requests.proposer_id`.
    proposerId: uuid('proposer_id'),
    /**
     * Glossary-term IDs the proposer wants to ADD to the position (see the
     * additive-semantics `@design` note above). Validated at the
     * application layer against `glossary_terms.is_theme = true`. Empty
     * means "propose no themes"; legacy rows predating this column read as
     * empty, which is the correct no-op.
     */
    proposedThemeIds: jsonb('proposed_theme_ids').$type<string[]>().notNull().default([]),
    /**
     * Chunk IDs the proposer wants to ADD to the position (see the
     * additive-semantics `@design` note above). Validated at the
     * application layer against published, non-deleted chunks. Empty means
     * "propose no chunks".
     */
    proposedChunkIds: jsonb('proposed_chunk_ids').$type<string[]>().notNull().default([]),
    /**
     * Optional rationale from the proposer (why these tags belong on
     * this position). Capped at 2,000 chars by the application layer.
     */
    comment: text('comment'),
    /**
     * Lifecycle: `pending` (default), `accepted`, `rejected`,
     * `withdrawn`. All terminal states are immutable; idempotent at the
     * application layer. `removed` is a moderator's: from any of the four,
     * listed nowhere, the row kept as evidence
     * (`POSITION_EDIT_REQUEST_STATUS_REMOVED`).
     */
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    /** Set when the request leaves `pending`. */
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    /**
     * Snapshot of the position's linked theme / chunk sets at the moment
     * the request was resolved (captured pre-apply on accept). NULL while
     * pending; `resolved_base_theme_ids` is also NULL on rows resolved
     * before themes were proposable.
     *
     * @design why snapshot the base sets
     * The review UI computes a pending request's "will add" list against
     * the *live* link set so the owner sees the true effect of accepting
     * right now. But once a request is accepted the live set already
     * contains the proposed IDs, so a live-computed diff for a resolved
     * row would collapse to "nothing" and the history would not show what
     * the acceptance actually added. Storing the base sets at resolution
     * time lets the history render a stable `proposed − base` list for
     * resolved rows. Rejected / withdrawn rows capture the base too, so
     * their history shows what they would have added at the time they
     * were closed.
     */
    resolvedBaseThemeIds: jsonb('resolved_base_theme_ids').$type<string[]>(),
    resolvedBaseChunkIds: jsonb('resolved_base_chunk_ids').$type<string[]>(),
    /**
     * The user who moved the request out of `pending`. For accept /
     * reject this is the position owner; for withdraw this is the
     * proposer. NULL while pending or after the resolver's account is
     * hard-deleted (FK SET NULL).
     */
    resolverId: uuid('resolver_id'),

    // --- Text check of the comment ---
    /**
     * The SHA-256 (lowercase hex) of the text the text check last judged,
     * `positionEditRequestTextSql()`, and what it found
     * (`content_check_verdict`: `'passed'` or `'flagged'`). Same types and
     * meaning as the `chunk_edit_requests` columns of the same names. Both
     * `null` means never checked.
     *
     * @design Only the comment is judged
     * The comment is the one thing in a request its proposer wrote. The
     * proposed tags are ids: a theme is the operator's glossary term, and a
     * chunk has a check of its own, on its own row. A request without a
     * comment therefore has nothing to judge, is never queued, and counts as
     * shown-able as it is (`positionEditRequestTextPassedSql()`).
     *
     * @design Bound to the text, although a request is never edited today
     * As on `chunk_edit_requests`: the verdict is bound to the comment's
     * hash so that an "edit your pending suggestion" flow added later cannot
     * let a new comment inherit a pass, and so that Allow in the review
     * queue clears exactly the verdict the moderator read.
     *
     * Judged right after the submit's response, with the cron behind it
     * (`check-unchecked-position-edit-request-texts.ts`). Never sent to
     * visitors: the suggestions page selects
     * {@link PUBLIC_POSITION_EDIT_REQUEST_COLUMNS}.
     */
    contentCheckHash: varchar('content_check_hash', { length: 64 }),
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the comment for
     * (`TextCheckCategory` names), for the moderator who decides about it.
     * Written with the verdict, with a value only for `'flagged'`.
     */
    contentCheckCategories: text('content_check_categories').array(),
    /**
     * When the text check last failed to judge this request; `null` when it
     * has not failed since its last verdict. The same back-off as
     * `chunks.content_check_failed_at`.
     */
    contentCheckFailedAt: timestamp('content_check_failed_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    // "List pending requests for this position, newest first" — the
    // primary read on the owner's review surface.
    index('idx_position_edit_requests_position_status_created').on(
      table.positionId,
      table.status,
      table.createdAt.desc()
    ),
    // "My submitted requests" view for the proposer.
    index('idx_position_edit_requests_proposer_created').on(
      table.proposerId,
      table.createdAt.desc()
    ),
    // The admin dashboard's active members scan a date range over all proposers.
    index('idx_position_edit_requests_created_at').on(table.createdAt),
    // One pending suggestion per (position, proposer). The partial
    // predicate lets resolved rows accumulate freely while the single-
    // pending invariant the UI assumes is enforced by the DB; the
    // application layer reads it via `getViewerPendingEditRequestForPosition`
    // and catches the 23505 unique-violation as a tab-race backstop.
    uniqueIndex('uq_position_edit_requests_one_pending')
      .on(table.positionId, table.proposerId)
      .where(sql`status = 'pending'`),
    check(
      'position_edit_requests_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type PositionEditRequest = typeof positionEditRequests.$inferSelect;
export type NewPositionEditRequest = typeof positionEditRequests.$inferInsert;

/**
 * The `position_edit_requests` columns a page may read: every column but the
 * text check's own (`content_check_*`), which are the moderators'. Listed one
 * by one, so a column added later stays private until it is added here.
 */
export const PUBLIC_POSITION_EDIT_REQUEST_COLUMNS = {
  id: positionEditRequests.id,
  positionId: positionEditRequests.positionId,
  proposerId: positionEditRequests.proposerId,
  proposedThemeIds: positionEditRequests.proposedThemeIds,
  proposedChunkIds: positionEditRequests.proposedChunkIds,
  comment: positionEditRequests.comment,
  status: positionEditRequests.status,
  resolvedAt: positionEditRequests.resolvedAt,
  resolvedBaseThemeIds: positionEditRequests.resolvedBaseThemeIds,
  resolvedBaseChunkIds: positionEditRequests.resolvedBaseChunkIds,
  resolverId: positionEditRequests.resolverId,
  createdAt: positionEditRequests.createdAt,
  updatedAt: positionEditRequests.updatedAt,
} as const;

/** The text check's own columns, by their name prefix so that a new one is covered. */
type PositionEditRequestCheckColumn = Extract<keyof PositionEditRequest, `contentCheck${string}`>;

/**
 * An edit request as {@link PUBLIC_POSITION_EDIT_REQUEST_COLUMNS} selects it,
 * with the check's columns declared absent so that a whole
 * {@link PositionEditRequest} is not accepted in its place.
 */
export type PublicPositionEditRequest = Pick<
  PositionEditRequest,
  keyof typeof PUBLIC_POSITION_EDIT_REQUEST_COLUMNS
> & {
  [Column in PositionEditRequestCheckColumn]?: never;
};

/**
 * SQL: the text of an edit request that the text check judges: its comment,
 * empty when the request has none. What is judged, what is hashed
 * ({@link positionEditRequestTextHashSql}) and what is compared before a
 * verdict is written are this one expression.
 */
export const positionEditRequestTextSql = (): SQL<string> =>
  sql<string>`coalesce(${positionEditRequests.comment}, '')`;

/**
 * SQL: the SHA-256 (hex) of the request's current
 * {@link positionEditRequestTextSql}, as Postgres computes it; the value to
 * store in `content_check_hash` and to compare it against.
 */
export const positionEditRequestTextHashSql = (): SQL<string> =>
  sql<string>`encode(sha256(convert_to(${positionEditRequestTextSql()}, 'UTF8')), 'hex')`;

/**
 * SQL: nothing in the request waits for a verdict. Either it has no comment,
 * so no member's text is in it, or its current comment was judged `passed`.
 * False for a flagged comment, a never-checked one, and one changed since its
 * check.
 */
export const positionEditRequestTextPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${positionEditRequestTextSql()} = '' or (${positionEditRequests.contentCheckVerdict} = 'passed' and ${positionEditRequests.contentCheckHash} = ${positionEditRequestTextHashSql()}))`;

/**
 * Position Themes — junction between positions and the glossary terms
 * (themes) that describe them.
 *
 * @design master-vocabulary tag, mirror of position_chunks
 * Where `position_chunks` attaches user-generated cognitive units (UGC)
 * to a position, `position_themes` attaches curated vocabulary terms
 * from `glossary_terms` (e.g. pin, passed pawn, battery, kingside
 * attack). The two junctions share the same shape but live in different
 * lifecycles: chunks are created by users; themes are seeded master data
 * and tagged to positions through admin curation (initially) and
 * eventually by position owners and other-user proposals.
 *
 * Two separate junctions (rather than a polymorphic `position_tags`
 * table) keep referential integrity strict, simplify RLS, and let each
 * side evolve its lifecycle (visibility, voting, proposals) without
 * affecting the other.
 *
 * @design ON DELETE RESTRICT on term_id
 * Glossary terms are seeded master data and are not normally deleted.
 * The RESTRICT on `term_id` blocks accidental physical deletion of a
 * term that still has positions tagged with it; intentional removal
 * requires an explicit cleanup step (untag first, then delete).
 *
 * @design is_theme gate enforced in RLS
 * Only `glossary_terms` rows with `is_theme = true` are valid theme
 * tags. The application's theme picker filters on `is_theme = true`,
 * and the `position_themes` INSERT RLS policy re-asserts the same
 * predicate so the rule is enforced at the DB level rather than only in
 * the UI.
 *
 * Junction tables have no `updated_at` by convention (see the
 * file-level `@design updated_at update policy` note on `positions`).
 */
export const positionThemes = pgTable(
  'position_themes',
  {
    positionId: uuid('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    termId: uuid('term_id')
      .notNull()
      .references(() => glossaryTerms.id, { onDelete: 'restrict' }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    // NULL means the tag was attached by an admin batch / service role.
    attachedByUserId: uuid('attached_by_user_id'),
    ...createdAtOnly,
  },
  (table) => [
    primaryKey({ columns: [table.positionId, table.termId] }),
    // Reverse lookup index: "positions tagged with term X".
    index('idx_position_themes_term').on(table.termId),
  ]
);

export type PositionTheme = typeof positionThemes.$inferSelect;
export type NewPositionTheme = typeof positionThemes.$inferInsert;

/**
 * Position Content Revisions — append-only trail of an owner's own edits to
 * a position's authored content (title / FEN / description / puzzle
 * solution moves).
 *
 * @description
 * `positions` (and its sibling `puzzle_solutions`) keep no revision history
 * of their own — an edit overwrites the row in place. This table is the
 * durable, user-facing record of what changed: one row per successful edit
 * that actually changed at least one field, written in the same transaction
 * as the `positions` UPDATE so it can never drift from what's live.
 *
 * @design not the same thing as `user_activity_log`
 * `user_activity_log` already captures a similar `{field: {from, to}}` shape
 * for `fen` / `title` / `description`, but it is fire-and-forget (errors are
 * swallowed — see its own `@design` note, "NOT a trustworthy audit trail"),
 * admin-only, and never captures `puzzle_solutions` changes. This table is
 * the opposite on all three counts: written transactionally, public-facing,
 * and covers solution moves too. The two tables intentionally overlap in
 * content for edits to `fen`/`title`/`description` — that duplication buys
 * the admin log its own independent, best-effort-only failure mode without
 * coupling it to a user-facing feature's reliability requirements.
 *
 * @design `changes` shape
 * `{ [field]: { from, to } }`, reusing the same shape `diffFields()`
 * produces for the activity log. `field` is one of `fen` / `title` /
 * `description` (values are `string | null`) or `solutionMoves` (values are
 * `PuzzleSolutionMove[][]` — one array per alternative-solution row, to
 * match how `puzzle_solutions` can hold more than one row per position).
 * Only fields that actually changed are present; a row is only ever
 * inserted when `changes` is non-empty.
 *
 * @design editor_id nullable + ON DELETE SET NULL
 * Only the position's owner can edit its content today (see
 * `position_edit_requests` — third parties may only propose chunk-tag
 * changes), so `editorId` is always the owner at insert time. It is kept as
 * its own column (rather than assumed-equal to `positions.user_id`) so nothing
 * here has to change if a future edit-request flow adds a real "apply a
 * third party's accepted proposal" writer. Nulled on hard-delete, mirroring
 * `positions.user_id`, so the row (and the fact that *someone* made this
 * edit) survives.
 *
 * @design positionId ON DELETE CASCADE, no updated_at
 * Revisions are 1:N to a position and have no meaning without it. Append-
 * only by design (mirrors `user_activity_log` / `moderation_actions`), so
 * there is nothing for `updated_at` to track.
 */
export const positionContentRevisions = pgTable(
  'position_content_revisions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    positionId: uuid('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    editorId: uuid('editor_id'),
    changes: jsonb('changes').$type<Record<string, { from: unknown; to: unknown }>>().notNull(),

    // --- Text check of the author's words this edit replaced and wrote ---
    /**
     * What the text check found in the text this row holds,
     * {@link problemRevisionTextSql}: `'passed'` or `'flagged'`, and `null`
     * while it has not been judged (or has no text to judge).
     *
     * @design A verdict per row, and no hash of the judged text
     * The other checked tables store the SHA-256 of the text a verdict was
     * made for, because their text can be edited under the verdict. A
     * revision is append-only: its `changes` are written once and never
     * updated, so a verdict on the row is a verdict on its text for good.
     * It is the row's own verdict, not a copy of the problem's: the
     * problem's covers its current text only, and would leave unjudged both
     * the rows older than these columns and a row whose problem was edited
     * again before the check read it.
     *
     * @design Who reads it
     * The verdict and the categories are a classifier's judgement about a
     * member's writing, kept for the moderators and never sent to visitors.
     * The web's edit history page shows every row whatever its verdict, as
     * it did before the check. The app shows another member's words from a
     * row only when the verdict is `'passed'`, since it may show other
     * members' text only when it is filtered.
     */
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the row for (`TextCheckCategory`
     * names), for the moderator who decides about it. Written with the
     * verdict, with a value only for `'flagged'`.
     */
    contentCheckCategories: text('content_check_categories').array(),
    /**
     * When the text check last failed to judge this row; `null` when it has
     * not failed since its last verdict. The same back-off as
     * `positions.content_check_failed_at`.
     */
    contentCheckFailedAt: timestamp('content_check_failed_at', { withTimezone: true }),
    ...createdAtOnly,
  },
  (table) => [
    // "Show this position's edit history, newest first" — the read the pages
    // make. The text check's queue has no index of its own: the table is
    // small, and the check reads it once every ten minutes.
    index('idx_position_content_revisions_position_created').on(
      table.positionId,
      table.createdAt.desc()
    ),
    check(
      'position_content_revisions_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type PositionContentRevision = typeof positionContentRevisions.$inferSelect;
export type NewPositionContentRevision = typeof positionContentRevisions.$inferInsert;

/** SQL: `changes.<field>.<side>` when it is a non-empty string, else NULL. */
const changedTextSql = (field: 'title' | 'description', side: 'from' | 'to'): SQL => {
  const path = sql.raw(`'{${field},${side}}'`);
  return sql`case jsonb_typeof(${positionContentRevisions.changes} #> ${path}) when 'string' then nullif(${positionContentRevisions.changes} #>> ${path}, '') end`;
};

/**
 * SQL: the text of an edit that the text check judges — the title and the
 * description before and after the edit, then every note on the solution's
 * moves before and after it, joined by newlines. Only what the edit changed
 * and what is not empty is there; `''` when the edit changed no text (the
 * FEN alone, or the moves of a solution without notes). For a query or an
 * UPDATE whose rows are `position_content_revisions`.
 *
 * What is judged and what decides whether a row has anything to judge
 * (`problemRevisionCheckPopulation`) are this one expression.
 *
 * @design Both sides of the edit
 * A row is shown as "from … to …", so the words an edit replaced are read as
 * much as the words it wrote. They are judged as one text because one
 * verdict decides for the row.
 *
 * @design The notes are part of the text, the moves and the FEN are not
 * The notes are the author's own words, so a verdict without them would let
 * a note through unread, as for a problem (`problemTextSql`). The moves (SAN)
 * and the FEN are structure that was verified as legal chess when it was
 * written and has no room for a sentence; judging them would only spend the
 * budget.
 *
 * @design A malformed `changes` is not an error
 * The column is JSON without a schema in the database. A part that does not
 * have the expected shape comes out empty (a `case` on the type, and a `lax`
 * path for the notes) instead of failing the query, because one failing row
 * would stop the whole queue.
 */
export const problemRevisionTextSql = (): SQL<string> =>
  sql<string>`concat_ws(E'\\n',
    ${changedTextSql('title', 'from')},
    ${changedTextSql('title', 'to')},
    ${changedTextSql('description', 'from')},
    ${changedTextSql('description', 'to')},
    (select string_agg(note.value #>> '{}', E'\\n')
     from jsonb_path_query(${positionContentRevisions.changes}, 'lax $.solutionMoves.*[*][*].note ? (@.type() == "string" && @ != "")') as note(value))
  )`;

// Re-exported so existing imports of `PuzzleSolutionMove` from
// '@/lib/db/schema/positions' keep working after the puzzles split.
export type { PuzzleSolutionMove } from './puzzles';
