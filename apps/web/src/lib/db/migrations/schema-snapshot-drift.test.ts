/**
 * Layer 1, I5: the newest migration snapshot describes exactly the schema in
 * `src/lib/db/schema.ts`.
 *
 * It fails in two situations:
 * - the schema was edited and `drizzle-kit generate` was not run, so no
 *   migration carries the change;
 * - after a merge, the newest snapshot was generated on a branch that did not
 *   yet have the other side's migration, so it lacks that change and the next
 *   `drizzle-kit generate` would emit it again.
 *
 * `drizzle-kit/api` computes the diff in memory, without a database. Loading
 * it takes a few hundred milliseconds, which is why this check has its own
 * file. Other ordering checks are in `journal-invariants.test.ts`; the reasons
 * behind them in the module TSDoc of `./order.ts`.
 */
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

import * as schema from '@/lib/db/schema';

import { readJournal } from './journal';
import { regenerateSteps } from './order';

const DRIZZLE_DIR = join(__dirname, '..', '..', '..', '..', 'drizzle');

/** How many of the differing statements the failure message quotes. */
const STATEMENTS_SHOWN = 5;

type Snapshot = Parameters<typeof generateMigration>[0];

describe('schema snapshot drift', () => {
  it('I5: the newest snapshot matches src/lib/db/schema.ts, so generate has nothing to emit', async () => {
    const entries = readJournal(DRIZZLE_DIR);
    const latest = entries[entries.length - 1];
    const snapshotPath = join(DRIZZLE_DIR, 'meta', `${latest.tag.slice(0, 14)}_snapshot.json`);
    const previous = JSON.parse(readFileSync(snapshotPath, 'utf-8')) as Snapshot;
    const current = generateDrizzleJson(schema, previous.id);

    let statements: string[];
    try {
      statements = await generateMigration(previous, current);
    } catch (error) {
      // drizzle-kit asks whether a change is a rename and, without a TTY,
      // rejects instead. That is a difference too; treating it as a pass
      // would hide exactly the drift this test exists for.
      statements = [
        `(drizzle-kit could not diff without asking a question: ${error instanceof Error ? error.message : String(error)})`,
      ];
    }

    const message = [
      `src/lib/db/schema.ts differs from the newest snapshot (meta/${latest.tag.slice(0, 14)}_snapshot.json, migration ${latest.tag}). drizzle-kit generate would emit ${statements.length} statement(s), first:`,
      ...statements.slice(0, STATEMENTS_SHOWN).map((statement) => `  ${statement.trim()}`),
      'If you changed the schema and have not generated a migration for it, in apps/web run:',
      '  npx drizzle-kit generate --config drizzle.config.ts --name=<name>',
      "If this follows a merge, a migration your branch adds was generated without the other branch's changes in its snapshot. Regenerate each migration your branch adds (those main does not have) on top of main:",
      regenerateSteps([]),
    ].join('\n');
    expect(statements, message).toEqual([]);
  });
});
