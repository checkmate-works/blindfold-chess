/**
 * Pins how drizzle-orm's migrator chooses what to run, which every ordering
 * check relies on: it reads only the newest `created_at` and runs journal
 * entries whose `when` is greater (module TSDoc of `./order.ts`).
 *
 * The real `PgDialect.migrate` runs against a fake session that records what
 * it is asked to execute, so no database is needed, and the executed set is
 * compared with what `planMigrationRun` predicts. Comparing behaviour, not the
 * source text of `dialect.js`, keeps the test indifferent to how the
 * migrator is written and sensitive only to what it does.
 *
 * A Drizzle upgrade that changes the rule fails here. `scripts/migrate.ts`
 * also checks after `migrate()` that every journal entry has a row, for the
 * case this test cannot see.
 */
import type { SQL } from 'drizzle-orm';
import type { MigrationMeta } from 'drizzle-orm/migrator';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import type { JournalEntry } from './journal';
import { planMigrationRun } from './order';

const CONTRACT_CHANGED = [
  "drizzle-orm's migrator no longer chooses migrations the way planMigrationRun predicts.",
  'Read `migrate` in node_modules/drizzle-orm/pg-core/dialect.js again and make planMigrationRun',
  '(src/lib/db/migrations/order.ts) match it. If the migrator now decides by the set of applied',
  'migrations instead of the newest created_at, review whether the comparison with main',
  '(scripts/check-migration-order.ts), the build-time check in scripts/migrate.ts and',
  'regenerateSteps are still needed.',
].join('\n');

const dialect = new PgDialect();

const entries: JournalEntry[] = [10, 20, 30].map((when, idx) => ({
  idx,
  when,
  tag: `2026010100000${idx}_m${when}`,
}));

const migrations: MigrationMeta[] = entries.map((entry) => ({
  sql: [`select ${entry.when}`],
  folderMillis: entry.when,
  hash: `hash-${entry.when}`,
  bps: true,
}));

/**
 * Runs the real migrator with `rows` as the answer to its query for applied
 * migrations, and returns the `folderMillis` it recorded as applied and the
 * SQL of that query.
 */
async function runMigrator(rows: { id: number; hash: string; created_at: string }[]) {
  const executed: number[] = [];
  const queries: string[] = [];
  const tx = {
    execute: async (query: SQL) => {
      const { sql, params } = dialect.sqlToQuery(query);
      if (/^insert into/i.test(sql.trim())) executed.push(Number(params[1]));
      return [];
    },
  };
  const session = {
    execute: async () => [],
    all: async (query: SQL) => {
      queries.push(dialect.sqlToQuery(query).sql);
      return rows;
    },
    transaction: async (run: (transaction: typeof tx) => Promise<void>) => run(tx),
  };
  await dialect.migrate(migrations, session as unknown as Parameters<PgDialect['migrate']>[1], {
    migrationsFolder: 'unused',
  });
  return { executed, queries };
}

describe("drizzle-orm migrator's choice of migrations", () => {
  it.each([
    { scene: 'an empty database', appliedWhens: [] as number[] },
    { scene: 'a newest applied row between journal entries', appliedWhens: [20] },
    { scene: 'a newest applied row at the last journal entry', appliedWhens: [30] },
    { scene: 'a newest applied row past every journal entry', appliedWhens: [40] },
  ])('runs exactly what planMigrationRun predicts against $scene', async ({ appliedWhens }) => {
    // The migrator asks for one row only: the one with the newest created_at.
    // postgres.js returns bigint columns as strings, as here.
    const newest = appliedWhens.length === 0 ? [] : [Math.max(...appliedWhens)];
    const { executed } = await runMigrator(
      newest.map((when) => ({ id: 1, hash: `hash-${when}`, created_at: String(when) }))
    );
    const predicted = planMigrationRun(entries, appliedWhens).willRun.map((entry) => entry.when);
    expect(new Set(executed), CONTRACT_CHANGED).toEqual(new Set(predicted));
  });

  it('skips an older unapplied migration, which planMigrationRun reports as skipped', async () => {
    const { executed } = await runMigrator([{ id: 2, hash: 'hash-20', created_at: '20' }]);
    const plan = planMigrationRun(entries, [20]);
    expect(executed, CONTRACT_CHANGED).toEqual([30]);
    expect(
      plan.skipped.map((entry) => entry.when),
      CONTRACT_CHANGED
    ).toEqual([10]);
  });

  it('reads only the newest applied row', async () => {
    const { queries } = await runMigrator([]);
    expect(queries, CONTRACT_CHANGED).toHaveLength(1);
    expect(queries[0].replace(/\s+/g, ' '), CONTRACT_CHANGED).toMatch(
      /order by created_at desc limit 1/i
    );
  });
});
