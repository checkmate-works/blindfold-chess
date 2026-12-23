// Per-domain schema slice — shared games (公開対局).
//
// User-submitted blindfold games published for advice / study. AI games are
// otherwise client-only (localStorage); these tables are the first server-side
// persistence of a game, created only when a user chooses to publish one.
//
// Ownership model (see the feature design):
//  - Registered authors own a row via `author_id`.
//  - Account-less (anonymous) authors get a `game_tokens` row instead — a
//    hashed capability secret held client-side that lets them delete / unpublish
//    without an account, and claim the game on later sign-up. Losing the secret
//    leaves an orphan (admin-moderatable only) — accepted by design.
import type { FinalGameOutcome, Side } from '@blindfold-chess/types';
import { type SQL, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type {
  AiReviewContent,
  AiReviewJobStatus,
  AnalysisSummaryStats,
  ReviewMoment,
} from '@/lib/ai-review/types';
import type { EngineConfig, EngineKind } from '@/lib/engines';
import type { PositionEvaluation } from '@/lib/games/analysis/types';
import type {
  GamePlaySettings,
  MoveOperationLog,
  OperationTotals,
  PlaySettingsChangeEntry,
  UndoneMoveLog,
} from '@/lib/games/saved-game-types';
import { uuidv7 } from '@/lib/uuidv7';

import { chunks } from './chunks';
import { createdAtOnly, localeColumn, softDeleteTimestamp, timestamps } from './columns';

/**
 * Games — server-persisted snapshot of a blindfold game shared by a user.
 *
 * @design Immutable snapshot
 * Once published, the game facts (`moves`, `engine_config`, `result`,
 * `operation_logs`, …) never change — they record what was played. The only
 * mutable parts are the lifecycle (`status` / `deleted_at`) and the
 * author-supplied `title` / `description`. Editable commentary lives in the
 * separate `game_comments` table, never in this row.
 *
 * @design UUIDv7 primary key
 * `id` is a UUIDv7 (time-ordered, generated app-side via the `uuid` package),
 * used directly as the public URL identifier — there is no slug. Time-ordering
 * gives index-only keyset pagination for the gallery (`WHERE id < :cursor ORDER
 * BY id DESC`); the 74 random bits keep ids unguessable (not enumerable from
 * the embedded timestamp), which matters for the planned owner-only `private`
 * tier and for link safety generally.
 *
 * @design author_id nullable + ON DELETE SET NULL
 * Mirrors `chunks.user_id`: a registered author owns the row via `author_id`;
 * an account-less author has `author_id = NULL` and is represented instead by a
 * `game_tokens` row. If a registered author's account is hard-deleted, the FK
 * (defined Supabase-side) sets this NULL so the public catalog row survives as
 * an orphan rather than cascading away.
 *
 * @design Denormalized filter columns
 * `engine_kind` / `engine_elo` / `move_count` / `clean_rate` are derived from
 * the snapshot at publish time so the gallery can filter and sort without
 * opening the `moves` / `operation_logs` JSONB. `engine_elo` is a *unified*
 * approximate Elo (Maia rating passed through; Stockfish skill level mapped)
 * so games against both engines sort on one comparable strength axis.
 *
 * @design status / deleted_at lifecycle (two orthogonal axes)
 * `status` (varchar, not pgEnum, for additive extensibility like
 * `chunks.status`) is the author/visibility tier: `public` (default) |
 * `private` (非公開 — owner-only). `private` is a planned paid-member feature,
 * so nothing transitions a game into it yet; the column exists now only so the
 * value set never needs a later migration.
 * `deleted_at` is the orthogonal deletion / moderation tombstone (soft,
 * audit-friendly). The public catalog requires `deleted_at IS NULL AND status =
 * 'public'`. Deletion stamps `deleted_at` ONLY (status is left as-is), so the
 * two axes never overlap and "why is this row hidden?" has one answer each.
 */
export const games = pgTable(
  'games',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    // NULL for account-less submissions (control via game_tokens).
    authorId: uuid('author_id'),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),

    // --- Immutable game snapshot (read as a whole → JSONB) ---
    moves: jsonb('moves').$type<string[]>().notNull(),
    startingFen: varchar('starting_fen', { length: 100 }),
    /**
     * How many leading entries of `moves` were pre-played at setup (an opening
     * line or a pasted PGN) rather than played by the author. Together with
     * `starting_fen` this reconstructs the position the game actually started
     * from — `starting_fen` alone cannot, because opening/PGN starts keep the
     * standard start and seed `moves` instead. Also the offset aligning
     * `operation_logs` (one entry per in-session player move) with `moves`.
     * Null for legacy rows and plain standard-start games (no prefix).
     */
    setupPlies: integer('setup_plies'),
    playerColor: varchar('player_color', { length: 5 }).$type<Side>().notNull(),
    engineConfig: jsonb('engine_config').$type<EngineConfig>().notNull(),
    /** Per-move aid counts (self-reported, client-only). Null for legacy/absent. */
    operationLogs: jsonb('operation_logs').$type<MoveOperationLog[]>(),
    /**
     * Monotonic game-lifetime aid counters ({@link OperationTotals}). Unlike
     * `operation_logs` — whose entries are deleted when a move is undone —
     * these only ever increase during play, so peek → undo → replay cannot
     * launder the peek count (issue #95). The 1dan hidden-board evaluator
     * reads `peeks` from here; rows without it (published before this
     * column) fall back to the per-move sums and fail closed on any undo.
     * Self-reported like the rest of the snapshot. Null for legacy rows.
     */
    operationTotals: jsonb('operation_totals').$type<OperationTotals>(),
    /**
     * Per-move log records discarded by Undo / restart-from-position
     * ({@link UndoneMoveLog}), archived at the moment of the rollback so
     * "undo = the move never happened" applies only to the display log —
     * the audit record keeps what was tried (notably rejected SAN texts,
     * which `operation_totals` counts but cannot reconstruct). Capped and
     * re-bounded at publish. Null for legacy rows and rollback-free games.
     */
    undoneLogs: jsonb('undone_logs').$type<UndoneMoveLog[]>(),
    /**
     * Blindfold difficulty snapshot captured at game start (board visibility,
     * which side was hidden, piece shape / color) — the validated
     * `GamePlaySettings` subset. JSONB so the shape can evolve without a
     * migration. Null for legacy games and games published before this column.
     */
    playSettings: jsonb('play_settings').$type<GamePlaySettings>(),
    /**
     * Timeline of mid-game edits to the display-relevant blindfold settings
     * (the validated {@link PlaySettingsChangeEntry} subset). Folded over
     * `play_settings` per position so the replay shows what the player saw at
     * each move, not only at game start. JSONB so the shape can evolve without
     * a migration. Null when the player never changed settings mid-game (the
     * common case) and for games published before this column.
     */
    playSettingsLog: jsonb('play_settings_log').$type<PlaySettingsChangeEntry[]>(),
    result: varchar('result', { length: 4 }).$type<FinalGameOutcome>().notNull(),

    // --- Denormalized for gallery filter / sort ---
    engineKind: varchar('engine_kind', { length: 20 }).$type<EngineKind>().notNull(),
    /** Unified approximate Elo (cross-engine comparable). */
    engineElo: integer('engine_elo').notNull(),
    /** Plies (half-moves, `moves.length`), not full moves. */
    moveCount: integer('move_count').notNull(),
    /** 0–100, blindfold "perf" (% of clean moves). Null when no logs. */
    cleanRate: integer('clean_rate'),

    // --- Text check of the title and description ---
    /**
     * The SHA-256 (lowercase hex) of the text the text check last judged,
     * `gameTextSql()`, and what it found (`content_check_verdict`: `'passed'`
     * or `'flagged'`). Same types and meaning as the `topic_posts` columns of
     * the same names. A game's text counts as checked only when
     * `gameTextPassedSql()` holds. Both `null` means never checked (a game
     * published before the check, or not reached yet).
     *
     * @design One verdict for the title and the description together
     * The two are written and edited together and shown together, so they
     * are judged as one text. Two verdicts would double the calls against the
     * check's daily budget for no difference in what the app can show: a game
     * is shown with both or not at all.
     *
     * @design The verdict is bound to the text it was made for
     * As for posts: editing the title or description needs no reset here.
     * Once the text changes its hash no longer matches, and the game falls
     * back to unchecked on its own — out of the app until the new text is
     * judged. The hash is computed by Postgres both when it is written and
     * when it is compared, over the same expression, so the two can never
     * disagree about the bytes.
     *
     * @design Judged after publishing, never while publishing
     * Publishing does not wait for the check: it would make publishing fail
     * whenever the external service is down. The game is judged right after
     * the response, with the cron behind it (`check-unchecked-game-texts.ts`).
     *
     * To re-judge every game under a new policy, write a migration that sets
     * both columns back to `NULL`. No index: as for posts, the unchecked rows
     * are a short queue the cron drains.
     */
    contentCheckHash: varchar('content_check_hash', { length: 64 }),
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the game for (`TextCheckCategory`
     * names, e.g. `INSULTS`), for the moderator who decides about it. Written
     * in the same UPDATE as the verdict, with a value only for `'flagged'`; a
     * `'passed'` verdict sets it to `null`.
     *
     * Which text they were found in is what `content_check_hash` says, for
     * them as for the verdict: they count only while it is the hash of the
     * current title and description. That is why they are kept here and not in a table of
     * their own, which would have to repeat the binding.
     *
     * `null` on a flagged row means the reason was not recorded (a verdict
     * older than this column). The names are the classifier's output, not the
     * member's writing, but they stay in the database: never in
     * notifications, emails or Sentry.
     */
    contentCheckCategories: text('content_check_categories').array(),
    /**
     * When the text check last failed to judge this game (the service threw
     * or timed out); `null` when it has not failed since its last verdict.
     * The check skips the game for `TEXT_CHECK_RETRY_AFTER_HOURS` after a
     * failure and clears the column when it writes a verdict — the same
     * back-off as `topic_posts.content_check_failed_at`, for the same reason:
     * every attempt spends the check's daily budget, so a text the service
     * keeps rejecting must not stay at the head of the queue.
     */
    contentCheckFailedAt: timestamp('content_check_failed_at', { withTimezone: true }),

    // --- Lifecycle ---
    status: varchar('status', { length: 20 }).notNull().default('public'),
    ...softDeleteTimestamp,
    ...createdAtOnly,
  },
  (table) => [
    index('idx_games_author').on(table.authorId),
    // Public catalog scan: visible, non-deleted rows. id (UUIDv7) carries the
    // chronological order, so pagination keys on id rather than a created_at index.
    index('idx_games_public')
      .on(table.id.desc())
      .where(sql`deleted_at IS NULL AND status = 'public'`),
    // The admin dashboard's UGC aggregation: a `created_at` range with
    // `deleted_at IS NULL`, bucketed per day. `idx_games_public` cannot serve
    // it — that index is keyed on `id` and is narrowed to public rows, while
    // the aggregation counts every non-deleted game. Partial on the
    // soft-delete filter the aggregation always carries.
    index('idx_games_created_at')
      .on(table.createdAt)
      .where(sql`deleted_at IS NULL`),
    index('idx_games_engine_elo').on(table.engineElo),
    index('idx_games_clean_rate').on(table.cleanRate),
    check(
      'games_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type GameRecord = typeof games.$inferSelect;
export type NewGameRecord = typeof games.$inferInsert;

/**
 * SQL: the text of a game that the text check judges — the title, a newline,
 * then the description (empty when there is none). What is judged, what is
 * hashed ({@link gameTextHashSql}) and what is compared before a verdict is
 * written are this one expression.
 */
export const gameTextSql = (): SQL<string> =>
  sql<string>`(${games.title} || E'\\n' || coalesce(${games.description}, ''))`;

/**
 * SQL: the SHA-256 (hex) of the game's current {@link gameTextSql}, as
 * Postgres computes it. Store this — not a hash computed in JavaScript — in
 * `content_check_hash`, so that the value written and the value compared
 * against come from the same function over the same bytes.
 */
export const gameTextHashSql = (): SQL<string> =>
  sql<string>`encode(sha256(convert_to(${gameTextSql()}, 'UTF8')), 'hex')`;

/**
 * SQL: the game's current title and description were judged `passed`. False
 * for a flagged game, a never-checked game, and a game whose title or
 * description was edited since its check (its hash no longer matches).
 */
export const gameTextPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${games.contentCheckVerdict} = 'passed' and ${games.contentCheckHash} = ${gameTextHashSql()})`;

/**
 * Game Tokens — capability secret for account-less game ownership.
 *
 * @design Secret isolation (separate table, not a column on `games`)
 * The hashed token is a credential. Keeping it out of the broadly-public
 * `games` row means the catalog / detail SELECTs never touch it, and RLS can
 * deny all SELECT on this table (service-role-only) while `games` stays public.
 * NOT a normalization requirement (the relation is 1:0..1) — purely security +
 * lifecycle isolation.
 *
 * @design PK = FK (1:1)
 * `game_id` is both primary key and the FK to `games`, enforcing at most one
 * token per game. On claim (anonymous → registered) the app sets
 * `games.author_id` and deletes this row; the token is then unnecessary.
 */
export const gameTokens = pgTable('game_tokens', {
  gameId: uuid('game_id')
    .primaryKey()
    .references(() => games.id, { onDelete: 'cascade' }),
  /** Hash of the client-held secret (raw token is never stored). */
  tokenHash: text('token_hash').notNull(),
  termsVersion: varchar('terms_version', { length: 20 }),
  termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
  ...createdAtOnly,
});

export type GameToken = typeof gameTokens.$inferSelect;
export type NewGameToken = typeof gameTokens.$inferInsert;

/**
 * Game Comments — third-party advice on a shared game.
 *
 * @description
 * The social layer: members leave advice on the game as a whole (`ply IS NULL`)
 * or anchored to a specific move (`ply = N`). Writing is members-only (enforced
 * in the action); `author_id` is nullable only so a hard-deleted commenter's
 * advice survives the FK `ON DELETE SET NULL` (rendered "deleted user"),
 * matching `chunk_edit_requests.proposer_id`.
 *
 * @design Reddit-style threading (`parent_id`)
 * Replies self-reference via `parent_id` (`ON DELETE CASCADE`: hard-deleting a
 * comment drops its subtree). A reply inherits its parent's `ply` (enforced in
 * the action), so a whole move's thread shares one `ply` and the tree is built
 * per-ply on the client — the same shape `topic_posts` uses. `updated_at`
 * advances past `created_at` on an in-place edit, driving the "(edited)" label.
 * Likes reuse the generic polymorphic `likes` table (`target_type =
 * 'game_comment'`), so there is no per-comment likes table.
 *
 * Forward-compatible (additive, deferred): `glyph`, a `line` JSONB suggested
 * continuation.
 */
export const gameComments = pgTable(
  'game_comments',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    /**
     * 0-based index into `games.moves[]`; NULL anchors the comment to the game
     * as a whole. NULL deliberately carries two readings that share one thread
     * (shown on the review's opening board): "about the whole game" and, for a
     * custom-FEN / seeded-prefix game, "about the start position" — the UI
     * swaps the thread's heading on that distinction (see `GameReview`) rather
     * than minting a second anchor value, because a commenter can't
     * meaningfully be asked to pick between the two.
     */
    ply: integer('ply'),
    /** Parent comment for replies; NULL for a top-level comment on the move. */
    parentId: uuid('parent_id').references((): AnyPgColumn => gameComments.id, {
      onDelete: 'cascade',
    }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    authorId: uuid('author_id'),
    body: text('body').notNull(),

    // --- Text check of the body ---
    /**
     * The SHA-256 (lowercase hex) of the body the text check last judged,
     * and what it found (`content_check_verdict`: `'passed'` or `'flagged'`).
     * Same types and meaning as the `topic_posts` and `games` columns of the
     * same names. A comment counts as checked only when
     * `gameCommentTextPassedSql()` holds, and that is the filter that lets
     * the app show a comment written by another member. Both `null` means
     * never checked (a comment written before the check, or not reached yet).
     *
     * @design Judged right after the response, with the cron behind it
     * A write never waits for the service and never fails because it is
     * down, so the check is not called inside the write: the comment is
     * judged once the response is out, and the cron judges what that misses
     * (`check-unchecked-game-comment-texts.ts`).
     *
     * @design The verdict is bound to the body it was made for
     * As for posts: editing a comment needs no reset here. Once the body
     * changes its hash no longer matches and the comment is unchecked again.
     * The hash is computed by Postgres both when it is written and when it is
     * compared, so the two can never disagree about the bytes. Recording a
     * verdict never moves `updated_at`, which would label the comment
     * "(edited)".
     *
     * To re-judge every comment under a new policy, write a migration that
     * sets both columns back to `NULL`. No index: the unchecked rows are a
     * short queue the cron drains.
     */
    contentCheckHash: varchar('content_check_hash', { length: 64 }),
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the comment for (`TextCheckCategory`
     * names, e.g. `INSULTS`), for the moderator who decides about it. Written
     * in the same UPDATE as the verdict, with a value only for `'flagged'`; a
     * `'passed'` verdict sets it to `null`.
     *
     * Which text they were found in is what `content_check_hash` says, for
     * them as for the verdict: they count only while it is the hash of the
     * current body. That is why they are kept here and not in a table of
     * their own, which would have to repeat the binding.
     *
     * `null` on a flagged row means the reason was not recorded (a verdict
     * older than this column). The names are the classifier's output, not the
     * member's writing, but they stay in the database: never in
     * notifications, emails or Sentry.
     */
    contentCheckCategories: text('content_check_categories').array(),
    /**
     * When the text check last failed to judge this comment (the service
     * threw or timed out); `null` when it has not failed since its last
     * verdict. The comment stays out of the queue for
     * `TEXT_CHECK_RETRY_AFTER_HOURS` after a failure, and the column is
     * cleared when a verdict is written — the same back-off as
     * `topic_posts.content_check_failed_at`, for the same reason: every
     * attempt spends the check's daily budget, so a text the service keeps
     * rejecting must not stay at the head of the queue.
     */
    contentCheckFailedAt: timestamp('content_check_failed_at', { withTimezone: true }),

    ...softDeleteTimestamp,
    ...timestamps,
  },
  (table) => [
    index('idx_game_comments_game_ply').on(table.gameId, table.ply),
    index('idx_game_comments_parent').on(table.parentId),
    // The admin dashboard's active members scan a date range over all games.
    index('idx_game_comments_created_at')
      .on(table.createdAt)
      .where(sql`deleted_at IS NULL`),
    check(
      'game_comments_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type GameComment = typeof gameComments.$inferSelect;
export type NewGameComment = typeof gameComments.$inferInsert;

/**
 * SQL: the SHA-256 (hex) of the comment's current body, as Postgres computes
 * it. Store this — not a hash computed in JavaScript — in
 * `content_check_hash`, so that the value written and the value compared
 * against come from the same function over the same bytes.
 */
export const gameCommentTextHashSql = (): SQL<string> =>
  sql<string>`encode(sha256(convert_to(${gameComments.body}, 'UTF8')), 'hex')`;

/**
 * SQL: the comment's current body was judged `passed`. False for a flagged
 * comment, a never-checked comment, and a comment edited since its check (its
 * hash no longer matches).
 */
export const gameCommentTextPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${gameComments.contentCheckVerdict} = 'passed' and ${gameComments.contentCheckHash} = ${gameCommentTextHashSql()})`;

/**
 * Game Chunks — community-suggested chunk (piece-coordination pattern) links
 * on a specific move of a shared game.
 *
 * @description
 * The "this position applies this chunk" layer: any signed-in member can link a
 * published `chunks` row to a move (`ply`), tagging the game with known
 * patterns. Mirrors `position_chunks` (the position↔chunk junction) but adds
 * `ply` (the move it applies to) and `suggested_by_id` (who linked it, for
 * attribution + own-removal). Unlike an overlay, the chunk's own board is the
 * reference — the link is an assertion, not a coordinate mapping.
 *
 * @design ON DELETE RESTRICT on chunk_id
 * Mirrors `position_chunks`: a chunk that is still referenced by a game cannot
 * be hard-deleted, protecting the link's target. `game_id` cascades (deleting a
 * game drops its links). `suggested_by_id` → auth.users SET NULL (custom SQL).
 */
export const gameChunks = pgTable(
  'game_chunks',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    /** 0-based index into `games.moves[]` the chunk is asserted to apply to. */
    ply: integer('ply').notNull(),
    chunkId: uuid('chunk_id')
      .notNull()
      .references(() => chunks.id, { onDelete: 'restrict' }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    suggestedById: uuid('suggested_by_id'),
    ...createdAtOnly,
  },
  (table) => [
    // One link per (game, move, chunk); a second member "linking" the same
    // chunk is a no-op rather than a duplicate. Its leading (game_id, ply)
    // prefix also serves the per-game / per-move lookups, so no separate
    // (game_id, ply) index is needed.
    unique('uq_game_chunks').on(table.gameId, table.ply, table.chunkId),
    // chunk_id is not covered by the game_id-leading unique; index it for the
    // ON DELETE RESTRICT reference check and the future chunk→games backlink.
    index('idx_game_chunks_chunk').on(table.chunkId),
  ]
);

export type GameChunk = typeof gameChunks.$inferSelect;
export type NewGameChunk = typeof gameChunks.$inferInsert;

/**
 * Game AI Reviews — LLM coach commentary on a shared game.
 *
 * @description
 * One review per (game, locale): the game snapshot is immutable, so its
 * review was generated once and is served from here forever. Each was built
 * from a browser-side Stockfish sweep whose numbers the server re-derived
 * (see `@/lib/games/analysis`), then narrated by an LLM.
 *
 * @design Read-only since generation was retired
 * Generating reviews was retired in 2026-12 (unused, and the paid plan's only
 * benefit, which the support model dropped). Nothing inserts here any more;
 * the existing rows are published content and keep being served by
 * `@/lib/ai-review/queries`, so the table stays.
 *
 * @design content / moments split (engine vs LLM authorship)
 * `moments` holds the server-derived engine facts (evals, cp loss, best
 * moves, judgments); `content` holds the LLM's validated prose, which
 * references moments by ply only. Keeping them in separate columns preserves
 * the authorship boundary end-to-end: nothing the LLM emitted can be
 * mistaken for (or overwrite) an engine number. See `@/lib/ai-review/types`.
 *
 * @design Immutable, no regeneration
 * Like the parent `games` row, a review never changes once written (no
 * `updated_at`). The `(game_id, locale)` UNIQUE is simultaneously the cache
 * key and the concurrent-generation guard (losers of the race read the
 * winner's row).
 *
 * @design generated_by_id
 * Who triggered the generation — audit
 * only, never authorization: reading is public like the game itself. FK to
 * auth.users is defined Supabase-side with ON DELETE SET NULL so the shared
 * cache survives its generator's account deletion.
 */
export const gameAiReviews = pgTable(
  'game_ai_reviews',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    /** BCP 47 tag from `SUPPORTED_LOCALES` — the language the prose is in. */
    locale: localeColumn(),
    /** Validated LLM prose ({@link AiReviewContent}) — never engine numbers. */
    content: jsonb('content').$type<AiReviewContent>().notNull(),
    /** Server-derived critical moments ({@link ReviewMoment}) — engine facts. */
    moments: jsonb('moments').$type<ReviewMoment[]>().notNull(),
    /** Aggregate player stats the review was based on. */
    summaryStats: jsonb('summary_stats').$type<AnalysisSummaryStats>().notNull(),
    /** LLM model id that wrote `content` (e.g. "gpt-5-mini"). */
    model: varchar('model', { length: 100 }).notNull(),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    generatedById: uuid('generated_by_id'),
    ...createdAtOnly,
  },
  (table) => [
    // Cache key + race guard (see TSDoc).
    unique('uq_game_ai_reviews_game_locale').on(table.gameId, table.locale),
  ]
);

export type GameAiReviewRecord = typeof gameAiReviews.$inferSelect;
export type NewGameAiReviewRecord = typeof gameAiReviews.$inferInsert;

/**
 * AI review generation jobs — the queue that was behind the asynchronous
 * coach review.
 *
 * @design No writer since generation was retired
 * Generating reviews was retired in 2026-12, and with it the action that
 * enqueued these rows, the worker that processed them and the cron that swept
 * stale ones. Nothing writes here any more; the table is kept for its
 * existing rows. The design notes below describe how it worked while it had
 * writers.
 *
 * @design Why a job row at all
 * Generation is a browser-side Stockfish sweep followed by a server-side LLM
 * call that takes tens of seconds. The first version ran that call inside the
 * Server Action and made the author wait on a spinner that did not survive a
 * tab switch. The job row is the server-side state that replaces the
 * spinner: the action charges and enqueues, the work runs after the response
 * (`after()`), and the page — on any later visit — reads this row to show
 * "accepted" instead of offering the button again. The finished review still
 * lands in `game_ai_reviews`; this table never holds prose.
 *
 * @design The engine sweep travels with the job
 * The evaluations are the client's contribution and exist nowhere else, so
 * the row carries them (already shape-validated by the action) until the
 * worker has derived the review's moments from them. At most ~200 small
 * objects; they are dead weight once the job is `done`, kept for the admin
 * eye rather than reaped.
 *
 * @design One live job per (game, locale)
 * The partial unique index over `status IN ('pending', 'processing')` is the
 * double-submit guard: a second click while a job is live hits the index
 * instead of queueing a second generation. Finished rows (`done` / `failed`)
 * leave the index, so a failed job can be retried.
 *
 * `requested_by_id` references auth.users with ON DELETE CASCADE in custom
 * SQL: a purged requester has no review to receive.
 */
export const gameAiReviewJobs = pgTable(
  'game_ai_review_jobs',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    /** BCP 47 tag from `SUPPORTED_LOCALES` — the language to write the review in. */
    locale: localeColumn(),
    // references auth.users — FK defined in custom SQL (ON DELETE CASCADE).
    requestedById: uuid('requested_by_id').notNull(),
    /** The client's engine sweep, one entry per position, consumed by the worker. */
    evaluations: jsonb('evaluations').$type<PositionEvaluation[]>().notNull(),
    /** `pending` → `processing` → `done` | `failed` (see {@link AiReviewJobStatus}). */
    status: varchar('status', { length: 20 })
      .$type<AiReviewJobStatus>()
      .notNull()
      .default('pending'),
    /** Worker claims so far; the sweeper refunds instead of retrying past `AI_REVIEW_JOB_MAX_ATTEMPTS`. */
    attempts: integer('attempts').notNull().default(0),
    /** Why a `failed` job failed — an `AiReviewError` code. */
    error: varchar('error', { length: 50 }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('uq_game_ai_review_jobs_live')
      .on(table.gameId, table.locale)
      .where(sql`status IN ('pending', 'processing')`),
    // The sweeper's scan: stale rows by status, oldest `updated_at` first.
    index('idx_game_ai_review_jobs_status_updated').on(table.status, table.updatedAt),
  ]
);

export type GameAiReviewJobRecord = typeof gameAiReviewJobs.$inferSelect;
export type NewGameAiReviewJobRecord = typeof gameAiReviewJobs.$inferInsert;
