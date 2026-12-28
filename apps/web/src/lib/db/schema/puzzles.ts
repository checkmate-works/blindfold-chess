// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — puzzles.
//
// Puzzle solution moves — sibling table to `positions` that stores per-puzzle
// solution lines.
import type { PuzzleSolutionMove } from '@blindfold-chess/features/puzzle';
import { type SQL, sql } from 'drizzle-orm';
import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { createdAtOnly } from './columns';
import { positions } from './positions';

/**
 * Puzzle Solutions — correct move sequences for puzzle-type positions.
 *
 * @description
 * Stores the solution line(s) for positions with `type = 'puzzle'`.
 * Each row represents one valid solution; a puzzle with multiple correct
 * first moves has multiple rows sharing the same `positionId`.
 *
 * @design Rationale for normalization — avoid turning `positions` into an STI table
 * If puzzle-specific data (the solution moves) were added to the `positions`
 * table as nullable columns, the table would accumulate NULL columns per type,
 * similar to Rails' Single Table Inheritance. Instead, puzzle-specific data
 * is split into a separate table to keep concerns clearly separated.
 *
 * @design Rationale for consolidated `solutionMoves` JSONB storage
 * Each row stores a single array of `{ san, note }` objects — the move and its
 * optional note live in the same element. This replaced an earlier design that
 * used parallel `solution_line: text` + `notes: jsonb Array<string|null>` columns,
 * where per-move notes were matched to moves by index. The parallel-index design
 * was a latent bug surface (truncating one array out of sync silently broke the
 * mapping); the consolidated shape makes the invariant structural.
 *
 * The `solution_line` column is kept as a read-only archive of the pre-migration
 * denormalized form. Newly inserted rows write `solutionMoves` only; `solutionLine`
 * stays NULL. The column can be dropped outright once we have confidence
 * that no external tooling reads it.
 *
 * @design Rationale for SAN format
 * Every API in the chess-core package (`validateMoveSequence`, `executeMove`,
 * `getLegalMoves`) is SAN-based, so the `san` field in each element goes into
 * those APIs unchanged. The key name `san` matches the `AlgebraicNotation` /
 * `SAN` vocabulary used throughout the codebase.
 *
 * @design Representing alternative solutions
 * Alternative solutions are represented by inserting multiple rows with the
 * same `positionId`.
 * Example: if both `Nf3` and `Bg5` are correct, store 2 rows with
 * `solutionMoves: [{san:'Nf3',note:null}]` and `solutionMoves: [{san:'Bg5',note:null}]`.
 * Alternative paths in multi-move puzzles are represented the same way.
 *
 * @example
 * // Single-move puzzle with a note on the only move
 * { positionId: '...', solutionMoves: [
 *     { san: 'Nf3', note: 'develops and eyes e5' }
 *   ] }
 *
 * // Multi-move (player move → opponent response → player move), note on move 1 only
 * { positionId: '...', solutionMoves: [
 *     { san: 'Qh7+', note: 'forcing check' },
 *     { san: 'Kf8', note: null },
 *     { san: 'Qh8#', note: null }
 *   ] }
 */
export type { PuzzleSolutionMove };

export const puzzleSolutions = pgTable(
  'puzzle_solutions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    positionId: uuid('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    solutionLine: text('solution_line'), // archive of pre-migration denormalized line; new rows leave NULL
    solutionMoves: jsonb('solution_moves').$type<PuzzleSolutionMove[]>().notNull().default([]),
    ...createdAtOnly,
  },
  (table) => [index('idx_puzzle_solutions_position').on(table.positionId)]
);

export type PuzzleSolution = typeof puzzleSolutions.$inferSelect;
export type NewPuzzleSolution = typeof puzzleSolutions.$inferInsert;

/**
 * SQL: the text of a problem that the text check judges — the title, a
 * newline, the description (empty when there is none), then every note on a
 * solution's moves, each after a newline, in the order of the solutions and
 * of their moves. A position-memory problem has no solution, so its text
 * ends with the description. For a query or an UPDATE whose rows are `positions`.
 *
 * What is judged, what is hashed ({@link problemTextHashSql}) and what is
 * compared before a verdict is written are this one expression.
 *
 * @design The notes are part of the text
 * They are the author's own words, shown to whoever solves the puzzle. A
 * verdict over the title and description alone would let a note through
 * unread. The moves themselves are left out: they were verified as legal
 * chess moves when the puzzle was written.
 *
 * @design `positions.id` is spelled out inside the subquery
 * Drizzle drops the table name of a column it renders in a query over a
 * single table. Inside the subquery a bare `id` would mean
 * `puzzle_solutions.id`, and every puzzle would come out without notes. For
 * the same reason the subquery names its own columns by hand.
 */
export const problemTextSql = (): SQL<string> =>
  sql<string>`(${positions.title} || E'\\n' || coalesce(${positions.description}, '') || coalesce((
    select string_agg(E'\\n' || (move.value ->> 'note'), '' order by solution.created_at, solution.id, move.position)
    from ${puzzleSolutions} as solution
    cross join lateral jsonb_array_elements(
      case jsonb_typeof(solution.solution_moves) when 'array' then solution.solution_moves else '[]'::jsonb end
    ) with ordinality as move(value, position)
    where solution.position_id = ${positions}.${sql.identifier('id')}
      and move.value ->> 'note' <> ''
  ), ''))`;

/**
 * SQL: the SHA-256 (hex) of the problem's current {@link problemTextSql}, as
 * Postgres computes it. Store this — not a hash computed in JavaScript — in
 * `positions.content_check_hash`, so that the value written and the value
 * compared against come from the same function over the same bytes.
 */
export const problemTextHashSql = (): SQL<string> =>
  sql<string>`encode(sha256(convert_to(${problemTextSql()}, 'UTF8')), 'hex')`;

/**
 * SQL: the problem's current title, description and notes were judged
 * `passed`. Not true for a flagged problem, a never-checked one, and one whose
 * text changed since its check (its hash no longer matches).
 */
export const problemTextPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${positions.contentCheckVerdict} = 'passed' and ${positions.contentCheckHash} = ${problemTextHashSql()})`;

/**
 * Featured Puzzles — the admin-curated pool the Daily Puzzle is drawn from.
 *
 * @description
 * Row existence IS pool membership: featuring inserts a row, unfeaturing
 * deletes it, so the table always reads as "the current pool" with no
 * status column to interpret. The daily reader (`getDailyPuzzle`) picks one
 * member per UTC day via a seeded hash; an empty pool hides the Daily
 * Puzzle card entirely.
 *
 * @design Separate table, not a `featured_at` column on `positions`
 * Curation is editorial data owned by admins, not an attribute of the UGC
 * row. Keeping it out of `positions` follows the same normalization
 * rationale as `puzzle_solutions` above, and lets RLS make the whole table
 * deny-by-default (ENABLE + FORCE, no policies — see rls_policies.sql). A flag
 * column on `positions` would be one client-grant regression away from being
 * self-settable by the puzzle's author via PostgREST; a separate table with no
 * policies does not depend on the `positions` grants staying narrow.
 *
 * @design No `featured_by` column, no `updated_at`
 * Who featured what (and the unfeature history) lives in
 * `moderation_actions` (`feature_puzzle` / `unfeature_puzzle`), keeping
 * admin attribution in the audit table.
 * Rows are insert/delete only, so there is nothing for `updated_at` to
 * track; `featured_at` doubles as the row's creation timestamp.
 *
 * @design `position_id` as primary key
 * A puzzle is either in the pool or not — a natural 1:0..1 relation, so the
 * FK itself is the key (no surrogate id, no separate unique index).
 * `onDelete: 'cascade'` covers physical deletes; soft-deleted puzzles are
 * filtered out by the daily reader instead (the row survives, which also
 * means an un-delete would restore pool membership). Enforcement that the
 * referenced position has `type = 'puzzle'` is at the app layer (the admin
 * action checks; the reader re-filters), since a DB-level check would need
 * a composite (id, type) FK for little gain.
 */
export const featuredPuzzles = pgTable('featured_puzzles', {
  positionId: uuid('position_id')
    .primaryKey()
    .references(() => positions.id, { onDelete: 'cascade' }),
  featuredAt: timestamp('featured_at', { withTimezone: true }).defaultNow().notNull(),
});

export type FeaturedPuzzle = typeof featuredPuzzles.$inferSelect;
