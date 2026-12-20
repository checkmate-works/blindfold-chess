/**
 * Reader for Drizzle's migration journal (`drizzle/meta/_journal.json`).
 *
 * The journal lists every migration in the order `drizzle-kit generate`
 * appended it: `tag` names the SQL file (`drizzle/<tag>.sql`) and `when` is
 * the millisecond timestamp the migrator stores as
 * `drizzle.__drizzle_migrations.created_at` once the migration has run. The
 * ordering checks in `./order.ts` work on these three fields only.
 *
 * Depends on nothing but Node's `fs` / `path`: `scripts/migrate.ts` (run by
 * `tsx` during the Vercel build) and `scripts/check-migration-order.ts` read it
 * as well as the unit tests, so it must not pull in Next.js or a database
 * client.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

/** One migration as the journal records it. */
export interface JournalEntry {
  /** Position in the journal, 0-based and consecutive. */
  idx: number;
  /** Millisecond timestamp; becomes `__drizzle_migrations.created_at` when applied. */
  when: number;
  /** File stem of the migration: `drizzle/<tag>.sql`. */
  tag: string;
}

function describeValue(value: unknown): string {
  return value === undefined ? 'undefined' : JSON.stringify(value);
}

/**
 * Parses the text of a `_journal.json` and returns its entries in file order.
 *
 * Throws, naming the offending entry and field, when the text is not JSON,
 * has no `entries` array, or an entry lacks an integer `idx`, an integer
 * `when` or a non-empty string `tag`. The checks built on the journal would
 * otherwise compare `undefined` and pass.
 */
export function parseJournal(text: string): JournalEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `Migration journal is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (typeof parsed !== 'object' || parsed === null || !('entries' in parsed)) {
    throw new Error('Migration journal has no "entries" field.');
  }
  const { entries } = parsed as { entries: unknown };
  if (!Array.isArray(entries)) {
    throw new Error('Migration journal field "entries" is not an array.');
  }
  return entries.map((entry: unknown, position): JournalEntry => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error(`Migration journal entry #${position} is not an object.`);
    }
    const { idx, when, tag } = entry as Record<string, unknown>;
    if (typeof idx !== 'number' || !Number.isInteger(idx)) {
      throw new Error(
        `Migration journal entry #${position} has a non-integer "idx": ${describeValue(idx)}.`
      );
    }
    if (typeof when !== 'number' || !Number.isInteger(when)) {
      throw new Error(
        `Migration journal entry #${position} has a non-integer "when": ${describeValue(when)}.`
      );
    }
    if (typeof tag !== 'string' || tag === '') {
      throw new Error(
        `Migration journal entry #${position} has no string "tag": ${describeValue(tag)}.`
      );
    }
    return { idx, when, tag };
  });
}

/** Reads and parses `<drizzleDir>/meta/_journal.json`. */
export function readJournal(drizzleDir: string): JournalEntry[] {
  return parseJournal(readFileSync(join(drizzleDir, 'meta', '_journal.json'), 'utf-8'));
}
