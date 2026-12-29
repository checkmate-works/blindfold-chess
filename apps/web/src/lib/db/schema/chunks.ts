// Split from schema/positions.ts on 2026-07-04. Per-domain
// schema slice — chunks.
//
// Knowledge chunks (the curriculum building block): the `chunks` catalog,
// the Qiita-style `chunk_edit_requests` workflow, and per-chunk
// `chunk_feedback_topics` flags. The position ↔ chunk join table
// (`position_chunks`) stays with the positions slice.
import { type SQL, sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type { BoardAnnotations } from '@/lib/board-annotations/types';

import { createdAtOnly, softDeleteTimestamp, timestamps } from './columns';

const EMPTY_BOARD_ANNOTATIONS_DEFAULT: BoardAnnotations = { arrows: [], circles: [] };

/**
 * Chunks — catalog of piece-coordination patterns.
 *
 * @description
 * A named chess piece-coordination pattern — for example a fianchetto,
 * a rook battery on the 7th rank, a French-style pawn chain, and so on.
 * Each row is a reusable building block that `positions` can link to via
 * `position_chunks`, describing which patterns a given memory position
 * contains.
 *
 * @design catalog, not discussion — why chunks is a separate table from topic_posts
 * Both `chunks` and `topic_posts` are UGC, but they differ in nature:
 * - `topic_posts` are **discussions** — free-form text tied to a topic
 *   (opening or square), with replies, likes, and ratings.
 * - `chunks` are **catalog entries** — structured data (FEN, slug, title)
 *   that serve as reusable building blocks linked to positions via the
 *   `position_chunks` junction table.
 *
 * Merging chunks into `topic_posts` via polymorphism (STI) was considered
 * but rejected because:
 * (a) chunks have unique columns (`representative_fen`, `slug`) that would
 *     become nullable in a shared table;
 * (b) chunks have a many-to-many relationship with `positions` via
 *     `position_chunks`, which is structurally different from the 1:N
 *     relationship `topic_posts` have with their topics;
 * (c) the RLS model differs — chunks are a public catalog editable only by
 *     the author, whereas topic_posts support reply permissions, ratings,
 *     and moderation workflows.
 *
 * The UI navigation places chunks alongside topics (linked from `/topics`)
 * because both are UGC, but the URL is `/chunks` (not `/topics/chunks`)
 * to reflect that chunks are a catalog, not a discussion forum.
 *
 * @design comments live in `topic_posts` (topicType='chunk')
 * The chunks/topic_posts table separation is about the catalog body itself
 * (see "@design catalog, not discussion" above). Discussions about a chunk
 * are stored in `topic_posts` with `topic_type='chunk'` and
 * `topic_key=chunk.slug`, following the same polymorphic pattern as 'square'
 * and 'opening' topic types. This preserves the rule that chunks are a catalog
 * (not a discussion forum) while letting the existing UGC discussion
 * infrastructure (replies, likes, moderation, rate-limit, activity log) be
 * reused unchanged.
 *
 * @design catalog of piece-coordination patterns
 * `chunks` is a catalog — not per-user scratch data. Each row represents one
 * recognizable pattern named by its submitter (title) and optionally
 * illustrated by a representative board (`representative_fen`).
 *
 * @design public catalog — UGC but globally visible
 * Chunks are user-submitted, but once created they function as a global
 * public catalog:
 * - SELECT is open to `anon` and `authenticated`.
 * - UPDATE / logical DELETE (via `deletedAt`) are restricted to the chunk's
 *   creator.
 * - Physical DELETE is restricted to the service role.
 * - Chunk creators cannot veto which positions link to their chunks —
 *   linking is governed by the position's owner (enforced in the
 *   `position_chunks` Server Actions), not by the chunk's owner.
 *
 * @design representative_fen is not unique
 * Multiple chunks may legitimately share the same `representative_fen`,
 * and conversely the same pattern may be illustrated by different boards.
 * `representative_fen` is a display-only identity (a thumbnail board for
 * the catalog entry), not a pattern identity, so NO UNIQUE constraint is
 * attached to it.
 *
 * @design type='memory' only is enforced at the application layer
 * The rule "only positions with type='memory' can link to chunks" is
 * enforced in Server Actions (e.g. the createPosition-style flows that
 * attach chunks), NOT at the database level.
 *
 * A DB-level alternative using a composite foreign key
 * `(position_id, position_type) REFERENCES positions(id, type)` plus a
 * CHECK constraint on the junction is technically possible in Postgres,
 * but it would require adding `UNIQUE (id, type)` to `positions` purely
 * to serve as the composite FK target. That cost was judged not worth it
 * for this feature, so the invariant is kept in application code.
 *
 * @design author attribution
 * Each row carries the `user_id` of the chunk's creator. The public UGC
 * flow (`/chunks/new`) sets this column from the authenticated Supabase
 * user via `createChunkEntry` (`lib/chunks/user-chunk-mutations.ts`).
 * Admin tooling (`/admin/chunks`) is read-only beyond soft-delete — it
 * does not author chunks — so the column has a single write path.
 *
 * @design FKs managed in custom SQL
 * `userId` → `auth.users` is defined in Supabase-side
 * `foreign_keys_and_grants.sql`, not in Drizzle references — following the
 * same pattern as `profiles.id`, `positions.userId`, and `topicPosts.userId`.
 *
 * @design user_id is nullable — orphaned chunks after account deletion
 * `userId` is intentionally nullable and the Supabase-side FK uses
 * `ON DELETE SET NULL`. When a user's account is hard-deleted, their
 * chunks are kept as orphaned public catalog entries (user_id becomes
 * NULL) rather than cascaded.
 *
 * This is intentional: chunks function as a global public catalog, and
 * removing them on author deletion would leave dangling references from
 * other users' `position_chunks` rows. Combined with
 * `position_chunks.chunk_id ON DELETE RESTRICT`, a CASCADE here would
 * also deadlock hard deletes through the FK graph. Orphaning is the
 * safer, review-friendly fallback; the usual deprecation path remains
 * logical delete via `deletedAt`, which is owner-controlled.
 *
 * @design logical delete
 * `deletedAt` enables soft-delete. Rows with a non-null `deletedAt` are
 * excluded from the public catalog at the application layer; service-role
 * admin tools can still see them for audit/recovery.
 */
export const chunks = pgTable(
  'chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    // Nullable so that hard-deleted authors leave orphaned public-catalog rows
    // rather than cascading and breaking position_chunks references.
    userId: uuid('user_id'),
    title: varchar('title', { length: 255 }).notNull(),
    /**
     * Public catalog URL segment (`/chunks/<slug>`) and the
     * `topic_posts.topic_key` for the chunk's discussion thread.
     *
     * @design draft-editable, published-locked
     * Editable while the chunk is in `status='draft'` — the workshop
     * state often involves naming churn so the URL needs to keep up.
     * Renames go through `updateChunkEntry`, which cascades the new
     * value to `topic_posts.topic_key` for every chunk-typed reply in
     * the same transaction so existing discussion threads stay
     * attached. Locked once `status='published'`: published links and
     * discussion pointers may have escaped to the wider web, so the
     * application layer rejects slug edits on the published path.
     */
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    description: text('description'),
    representativeFen: varchar('representative_fen', { length: 100 }).notNull(),
    /**
     * @design draft / published lifecycle
     *
     * Chunks describe piece-coordination patterns whose naming is often
     * collaborative — well-known shapes (fianchetto, rook battery)
     * resolve quickly, but novel variants need discussion before the
     * canonical title settles. The `status` column carries that
     * lifecycle:
     *
     * - `draft` — workshop state. Owner can edit freely; other users
     *   see it on the catalog (badged "Feedback wanted" / 提案募集中)
     *   and can submit Qiita-style edit-suggestion requests against the
     *   title / description (see `chunk_edit_requests`). New chunks
     *   created via the UGC flow default to `draft`.
     *
     *   The stored value stays `draft`, but nothing user-facing says
     *   "draft" any more. The word described the wrong thing: a draft
     *   here is already public and already listed — what distinguishes
     *   it is that the author is still soliciting a better name, which
     *   is what the `chunk_edit_requests` workflow and
     *   `chunk_feedback_topics` exist to serve. Renamed at the read
     *   layer only, following the same rule as
     *   `topic_posts.topic_type`: stored discriminators are never
     *   renamed, display labels are mapped on the way out.
     * - `published` — canonical state. The author has settled the title /
     *   description; the row is locked against owner edits at the
     *   application layer so the slug, title, and description that
     *   other users may have linked to remain stable. Publish is
     *   one-way; the only way out is soft delete via
     *   `deleteChunkEntry`. On the publish transition any still-
     *   pending `chunk_edit_requests` rows are auto-rejected in the
     *   same transaction so they do not strand behind the now-
     *   inaccessible review UI.
     *
     * Stored as varchar (not pgEnum) so future states (`archived`,
     * `deprecated`, …) can be added without an ALTER TYPE migration —
     * matches the existing `topicType` / `moderation_actions.action`
     * pattern.
     *
     * The column ships with `DEFAULT 'published'` so the migration that
     * introduces it leaves every existing row in the same state the
     * application treated them as before this column existed.
     */
    status: varchar('status', { length: 20 }).notNull().default('published'),
    /**
     * Set when `status` transitions to `'published'`. NULL for chunks
     * that are still in draft (or that have been re-drafted in
     * theory; publish is currently one-way so this column is
     * monotonic in practice). Distinct from `createdAt` so catalog
     * surfaces can sort by "recently published" instead of "recently
     * authored as a draft"; the activity log carries the audit-trail
     * equivalent but is not indexed for catalog queries.
     */
    publishedAt: timestamp('published_at', { withTimezone: true }),
    /**
     * Display-only board markup (arrows + circles) drawn on top of the
     * representative board to make the pattern instantly readable
     * (e.g. arrows showing the bishop's diagonal in a fianchetto, or the
     * rook battery's file). Inline JSONB rather than a side table because
     * each chunk owns at most one set of annotations and the data has no
     * independent identity. See
     * `apps/web/src/lib/board-annotations/types.ts` for the schema.
     */
    annotations: jsonb('annotations')
      .$type<BoardAnnotations>()
      .notNull()
      .default(EMPTY_BOARD_ANNOTATIONS_DEFAULT),

    // --- Text check of the title and description ---
    /**
     * The SHA-256 (lowercase hex) of the text the text check last judged,
     * `chunkTextSql()`, and what it found (`content_check_verdict`: `'passed'`
     * or `'flagged'`). Same types and meaning as the `games` and `topic_posts`
     * columns of the same names. A chunk's text counts as checked only when
     * `chunkTextPassedSql()` holds. Both `null` means never checked (a chunk
     * written before the check, or not reached yet).
     *
     * @design One verdict for the title and the description together
     * As for a published game: the two are written and edited together and
     * shown together, so they are judged as one text. Two verdicts would
     * double the calls against the check's daily budget for no difference in
     * what can be shown: a chunk is shown with both or not at all.
     *
     * @design The verdict is bound to the text it was made for
     * No write path resets these columns. A chunk's title and description
     * change through the owner's edit and through an accepted edit request
     * (`applyAcceptedProposal`); after either the hash no longer matches and
     * the chunk is unchecked on its own until the new text is judged. The
     * hash is computed by Postgres both when it is written and when it is
     * compared, over the same expression, so the two can never disagree about
     * the bytes.
     *
     * @design Judged after the write, never during it
     * Creating or editing a chunk does not wait for the check: it would fail
     * whenever the external service is down. The chunk is judged right after
     * the response, with the cron behind it
     * (`check-unchecked-chunk-texts.ts`).
     *
     * @design Never sent to visitors
     * The verdict and the categories are a classifier's judgement about a
     * member's writing, kept for the moderators. The public pages select
     * {@link PUBLIC_CHUNK_COLUMNS}, which leaves all four columns out.
     *
     * To re-judge every chunk under a new policy, write a migration that sets
     * both columns back to `NULL`. No index: the unchecked rows are a short
     * queue the cron drains.
     */
    contentCheckHash: varchar('content_check_hash', { length: 64 }),
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the chunk for (`TextCheckCategory`
     * names, e.g. `INSULTS`), for the moderator who decides about it. Written
     * in the same UPDATE as the verdict, with a value only for `'flagged'`; a
     * `'passed'` verdict sets it to `null`. They count only while
     * `content_check_hash` is the hash of the current text, like the verdict.
     */
    contentCheckCategories: text('content_check_categories').array(),
    /**
     * When the text check last failed to judge this chunk (the service threw
     * or timed out); `null` when it has not failed since its last verdict.
     * The check skips the chunk for `TEXT_CHECK_RETRY_AFTER_HOURS` after a
     * failure and clears the column when it writes a verdict: every attempt
     * spends the check's daily budget, so a text the service keeps rejecting
     * must not stay at the head of the queue.
     */
    contentCheckFailedAt: timestamp('content_check_failed_at', { withTimezone: true }),
    ...softDeleteTimestamp,
    ...timestamps,
  },
  (table) => [
    index('idx_chunks_user').on(table.userId),
    // Partial index for the public catalog listing, which orders by
    // `created_at DESC` and excludes soft-deleted rows. Mirrors the
    // `idx_positions_type_created_at` pattern on `positions`.
    index('idx_chunks_created_at')
      .on(table.createdAt.desc())
      .where(sql`deleted_at IS NULL`),
    check(
      'chunks_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type Chunk = typeof chunks.$inferSelect;
export type NewChunk = typeof chunks.$inferInsert;

/**
 * The `chunks` columns a public page may read: every column but the text
 * check's own (`content_check_*`). A query whose chunks are shown to visitors
 * selects these, never the whole table.
 *
 * @design The check's columns never reach a visitor
 * The public pages hand the chunks they read to Client Components, and
 * everything handed over is serialized into the page's payload, where any
 * visitor can read it whether or not it is drawn. The verdict and the
 * categories are a classifier's judgement about a member's writing, kept for
 * the moderators, who are the ones to decide whether it is right; sending
 * them along would publish that judgement beside the chunk.
 *
 * The columns are listed one by one rather than taken from the table minus
 * the check's, so a column added to `chunks` later stays private until
 * someone decides here that visitors may have it.
 */
export const PUBLIC_CHUNK_COLUMNS = {
  id: chunks.id,
  userId: chunks.userId,
  title: chunks.title,
  slug: chunks.slug,
  description: chunks.description,
  representativeFen: chunks.representativeFen,
  status: chunks.status,
  publishedAt: chunks.publishedAt,
  annotations: chunks.annotations,
  deletedAt: chunks.deletedAt,
  createdAt: chunks.createdAt,
  updatedAt: chunks.updatedAt,
} as const;

/** The text check's own columns, by their name prefix so that a new one is covered. */
type ChunkCheckColumn = Extract<keyof Chunk, `contentCheck${string}`>;

/**
 * A chunk as {@link PUBLIC_CHUNK_COLUMNS} selects it, the only shape that may
 * be handed to a Client Component. The check's columns are declared as
 * absent, not merely left out: TypeScript accepts an object with extra
 * properties, so without that a whole {@link Chunk} would still pass as one
 * of these and take the verdict with it.
 */
export type PublicChunk = Pick<Chunk, keyof typeof PUBLIC_CHUNK_COLUMNS> & {
  [Column in ChunkCheckColumn]?: never;
};

/**
 * SQL: the text of a chunk that the text check judges — the title, a newline,
 * then the description (empty when there is none), as for a published game.
 * What is judged, what is hashed ({@link chunkTextHashSql}) and what is
 * compared before a verdict is written are this one expression.
 */
export const chunkTextSql = (): SQL<string> =>
  sql<string>`(${chunks.title} || E'\\n' || coalesce(${chunks.description}, ''))`;

/**
 * SQL: the SHA-256 (hex) of the chunk's current {@link chunkTextSql}, as
 * Postgres computes it. Store this — not a hash computed in JavaScript — in
 * `content_check_hash`, so that the value written and the value compared
 * against come from the same function over the same bytes.
 */
export const chunkTextHashSql = (): SQL<string> =>
  sql<string>`encode(sha256(convert_to(${chunkTextSql()}, 'UTF8')), 'hex')`;

/**
 * SQL: the chunk's current title and description were judged `passed`. False
 * for a flagged chunk, a never-checked chunk, and a chunk whose title or
 * description changed since its check (its hash no longer matches).
 */
export const chunkTextPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${chunks.contentCheckVerdict} = 'passed' and ${chunks.contentCheckHash} = ${chunkTextHashSql()})`;

/**
 * Chunk Edit Requests — Qiita-style suggestions for a draft chunk's
 * title / description from users other than the chunk's owner.
 *
 * @description
 * Chunks describe piece-coordination patterns whose naming is often
 * collaborative — once a draft is up, other players can suggest a
 * cleaner title or a sharper description. The owner reviews each
 * suggestion and either accepts it (the proposed fields are applied
 * to the chunk in the same transaction) or rejects it. Proposers can
 * also withdraw their own pending requests.
 *
 * @design status lifecycle
 * `pending` → `accepted` | `rejected` | `withdrawn`. All terminal
 * states are immutable; idempotent at the application layer. Once a
 * chunk is published the application layer rejects new submissions
 * and rejects accept/reject on existing pending rows (they remain
 * pending and can be acted on if the owner un-publishes later). This
 * keeps the workshop semantics tight without needing to auto-resolve
 * everything at publish time.
 *
 * @design optional fields
 * `proposed_title` and `proposed_description` are independently
 * nullable so a request can target only what the proposer actually
 * wants to change — but the application layer requires at least one
 * to be present AND different from the chunk's current value at
 * submit time. The DB does not enforce this XOR-ish rule because
 * the comparison against current values can't live in a CHECK
 * constraint without a JOIN.
 *
 * @design proposer_id nullable + ON DELETE SET NULL
 * Mirrors the `chunks.user_id` semantics — if a proposer's account
 * is hard-deleted, the request survives with `proposer_id = NULL`
 * so the chunk owner's audit trail of past suggestions remains
 * intact. The application layer renders such rows as "(deleted
 * user)". `resolver_id` follows the same pattern for the owner who
 * accepted / rejected the request.
 *
 * @design chunkId ON DELETE CASCADE
 * Unlike `position_chunks.chunk_id` which is RESTRICT, edit
 * requests are tied 1:N to a specific chunk and have no value
 * without it. If a chunk is physically deleted (service-role only),
 * the requests go with it.
 */
export const chunkEditRequests = pgTable(
  'chunk_edit_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chunkId: uuid('chunk_id')
      .notNull()
      .references(() => chunks.id, { onDelete: 'cascade' }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL),
    // following the same pattern as `chunks.user_id`.
    proposerId: uuid('proposer_id'),
    /**
     * Proposed new title. Optional — a request may target only the
     * description. When present, validated against the same length /
     * non-empty rules `chunks.title` enforces on the create path.
     */
    proposedTitle: varchar('proposed_title', { length: 255 }),
    /**
     * Proposed new description. Optional — a request may target only
     * the title. Same length cap (5,000 chars) as the create path.
     */
    proposedDescription: text('proposed_description'),
    /**
     * Optional rationale from the proposer (why they suggested this
     * change). Useful for collaborative naming where the *reason* a
     * pattern should be called X is sometimes more important than the
     * name itself. Capped at 2,000 chars by the application layer.
     */
    comment: text('comment'),
    /**
     * Lifecycle: `pending` (default), `accepted`, `rejected`,
     * `withdrawn`. See @design above for transitions. `removed` is a
     * moderator's: from any of the four, listed nowhere, the row kept as
     * evidence (`CHUNK_EDIT_REQUEST_STATUS_REMOVED`).
     */
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    /** Set when the request leaves `pending`. */
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    /**
     * The user who moved the request out of `pending`. For
     * accept / reject this is the chunk owner, or the admin whose
     * deletion of the chunk rejected it; for withdraw this is
     * the proposer (equal to `proposer_id`). NULL while pending or
     * after the resolver's account is hard-deleted (FK SET NULL).
     */
    resolverId: uuid('resolver_id'),

    // --- Text check of the proposed title, proposed description and comment ---
    /**
     * The SHA-256 (lowercase hex) of the text the text check last judged,
     * `chunkEditRequestTextSql()`, and what it found
     * (`content_check_verdict`: `'passed'` or `'flagged'`). Same types and
     * meaning as the `chunks` columns of the same names. A request's text
     * counts as checked only when `chunkEditRequestTextPassedSql()` holds.
     * Both `null` means never checked.
     *
     * @design One verdict for the three fields together
     * The proposed title, the proposed description and the comment are
     * written in one submit and shown together as one suggestion, so they are
     * judged as one text: a suggestion is shown whole or not at all.
     *
     * @design Bound to the text, although a request is never edited today
     * A request's text is written once, by the submit. The verdict is still
     * bound to the text's hash, as everywhere else, so that an "edit your
     * pending suggestion" flow added later cannot let a new text inherit a
     * pass, and so that Allow in the review queue clears exactly the verdict
     * the moderator read.
     *
     * Judged right after the submit's response, with the cron behind it
     * (`check-unchecked-chunk-edit-request-texts.ts`). Never sent to
     * visitors: the public page selects
     * {@link PUBLIC_CHUNK_EDIT_REQUEST_COLUMNS}.
     */
    contentCheckHash: varchar('content_check_hash', { length: 64 }),
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the request for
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
    // "List pending requests for this chunk, newest first" — the
    // primary read on the owner's review surface.
    index('idx_chunk_edit_requests_chunk_status_created').on(
      table.chunkId,
      table.status,
      table.createdAt.desc()
    ),
    // "My submitted requests" view for the proposer.
    index('idx_chunk_edit_requests_proposer_created').on(table.proposerId, table.createdAt.desc()),
    // The admin dashboard's active members scan a date range over all proposers.
    index('idx_chunk_edit_requests_created_at').on(table.createdAt),
    // One pending suggestion per (chunk, proposer). The partial
    // predicate `WHERE status = 'pending'` lets resolved rows
    // (accepted / rejected / withdrawn) accumulate freely while the
    // single-pending invariant the UI assumes is enforced by the DB.
    // The application layer reads this row via
    // `getViewerPendingEditRequestForChunk` to hide the form, and
    // catches the 23505 unique-violation as a backstop against
    // tab-race double submits.
    uniqueIndex('uq_chunk_edit_requests_one_pending')
      .on(table.chunkId, table.proposerId)
      .where(sql`status = 'pending'`),
    check(
      'chunk_edit_requests_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type ChunkEditRequest = typeof chunkEditRequests.$inferSelect;
export type NewChunkEditRequest = typeof chunkEditRequests.$inferInsert;

/**
 * The `chunk_edit_requests` columns a public page may read: every column but
 * the text check's own (`content_check_*`), for the reason given on
 * {@link PUBLIC_CHUNK_COLUMNS}. Listed one by one, so a column added later
 * stays private until it is added here.
 */
export const PUBLIC_CHUNK_EDIT_REQUEST_COLUMNS = {
  id: chunkEditRequests.id,
  chunkId: chunkEditRequests.chunkId,
  proposerId: chunkEditRequests.proposerId,
  proposedTitle: chunkEditRequests.proposedTitle,
  proposedDescription: chunkEditRequests.proposedDescription,
  comment: chunkEditRequests.comment,
  status: chunkEditRequests.status,
  resolvedAt: chunkEditRequests.resolvedAt,
  resolverId: chunkEditRequests.resolverId,
  createdAt: chunkEditRequests.createdAt,
  updatedAt: chunkEditRequests.updatedAt,
} as const;

/** The text check's own columns, by their name prefix so that a new one is covered. */
type ChunkEditRequestCheckColumn = Extract<keyof ChunkEditRequest, `contentCheck${string}`>;

/**
 * An edit request as {@link PUBLIC_CHUNK_EDIT_REQUEST_COLUMNS} selects it,
 * with the check's columns declared absent so that a whole
 * {@link ChunkEditRequest} is not accepted in its place.
 */
export type PublicChunkEditRequest = Pick<
  ChunkEditRequest,
  keyof typeof PUBLIC_CHUNK_EDIT_REQUEST_COLUMNS
> & {
  [Column in ChunkEditRequestCheckColumn]?: never;
};

/**
 * SQL: the text of an edit request that the text check judges — the proposed
 * title, a newline, the proposed description, a newline, then the comment,
 * each empty when the request has none. What is judged, what is hashed
 * ({@link chunkEditRequestTextHashSql}) and what is compared before a verdict
 * is written are this one expression.
 */
export const chunkEditRequestTextSql = (): SQL<string> =>
  sql<string>`(coalesce(${chunkEditRequests.proposedTitle}, '') || E'\\n' || coalesce(${chunkEditRequests.proposedDescription}, '') || E'\\n' || coalesce(${chunkEditRequests.comment}, ''))`;

/**
 * SQL: the SHA-256 (hex) of the request's current
 * {@link chunkEditRequestTextSql}, as Postgres computes it; the value to store
 * in `content_check_hash` and to compare it against.
 */
export const chunkEditRequestTextHashSql = (): SQL<string> =>
  sql<string>`encode(sha256(convert_to(${chunkEditRequestTextSql()}, 'UTF8')), 'hex')`;

/**
 * SQL: the request's current text was judged `passed`. False for a flagged
 * request, a never-checked one, and one whose text changed since its check.
 */
export const chunkEditRequestTextPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${chunkEditRequests.contentCheckVerdict} = 'passed' and ${chunkEditRequests.contentCheckHash} = ${chunkEditRequestTextHashSql()})`;

/**
 * Chunk Feedback Topics — per-chunk flags marking which fields the author
 * explicitly wants feedback on.
 *
 * @design why a separate table (vs. boolean columns / array on `chunks`)
 * Feedback flags are only meaningful while the chunk is in draft and
 * are dropped on publish. A normalized table makes that lifecycle a
 * single `DELETE WHERE chunk_id = ?` (instead of resetting boolean
 * columns to false, which leaves stale NULL-ish state behind for
 * every published chunk that never used the feature). Sparse-data
 * efficiency: most published chunks carry zero rows; horizontal
 * columns would burn space across every row regardless. The same
 * normalization idiom is used by `likes`, `position_chunks`,
 * `topic_posts`, etc.
 *
 * @design topic as varchar (not pgEnum)
 * Matches `chunks.status` / `topic_posts.topicType` / `moderation_actions.action`:
 * new topics (`fen`, `annotations`, …) can be added without an
 * ALTER TYPE migration. The known-good set is enforced at the
 * application layer in `validateFeedbackTopics`.
 *
 * @design composite primary key
 * No surrogate `id` column — rows are never updated (write strategy
 * is "DELETE all + INSERT new" on every chunk save) and nothing
 * else FKs into this table, so `(chunk_id, topic)` is a sufficient
 * key and the UNIQUE constraint comes for free.
 *
 * @design ON DELETE CASCADE on chunk_id
 * The data has no value once the parent chunk is gone, so CASCADE
 * handles cleanup automatically without a service-role sweep.
 *
 * @design no updated_at
 * Junction-style table convention (see the file-level
 * `@design updated_at update policy` note on `positions`).
 */
export const chunkFeedbackTopics = pgTable(
  'chunk_feedback_topics',
  {
    chunkId: uuid('chunk_id')
      .notNull()
      .references(() => chunks.id, { onDelete: 'cascade' }),
    topic: varchar('topic', { length: 50 }).notNull(),
    ...createdAtOnly,
  },
  (table) => [primaryKey({ columns: [table.chunkId, table.topic] })]
);

export type ChunkFeedbackTopic = typeof chunkFeedbackTopics.$inferSelect;
export type NewChunkFeedbackTopic = typeof chunkFeedbackTopics.$inferInsert;
