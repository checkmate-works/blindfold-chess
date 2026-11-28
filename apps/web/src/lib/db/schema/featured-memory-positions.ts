// Per-domain schema slice — the curated position-memory set.
import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { positions } from './positions';

/**
 * Featured Memory Positions — the admin-curated position-memory problems the
 * mobile app offers.
 *
 * @description
 * Row existence IS membership: featuring inserts a row, unfeaturing deletes
 * it. The app shows no unmoderated user content (apps/mobile/CLAUDE.md), so
 * it lists only these, the way it lists only `featured_puzzles` among the
 * puzzles. The web keeps listing the whole pool and does not read this table.
 *
 * @design Its own table, not a kind column on `featured_puzzles`
 * `featured_puzzles` is also the Daily Puzzle's pool, and its reader trusts
 * every member to be a puzzle once the join's type filter passes. Mixing the
 * two kinds into one table would put a memory row one missing filter away
 * from becoming a Daily Puzzle. The rest follows `featured_puzzles`: deny-by-
 * default RLS so an author cannot feature their own position through
 * PostgREST, attribution in `moderation_actions` (`feature_memory_position`
 * / `unfeature_memory_position`) rather than a `featured_by` column, the FK
 * as the primary key, and the `type = 'memory'` invariant enforced by the
 * admin action and re-checked by the readers.
 */
export const featuredMemoryPositions = pgTable('featured_memory_positions', {
  positionId: uuid('position_id')
    .primaryKey()
    .references(() => positions.id, { onDelete: 'cascade' }),
  featuredAt: timestamp('featured_at', { withTimezone: true }).defaultNow().notNull(),
});

export type FeaturedMemoryPosition = typeof featuredMemoryPositions.$inferSelect;
