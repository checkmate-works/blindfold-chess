import type { Sql } from 'postgres';

/**
 * Gives `tables` of a DB suite's own schema the text check's columns where
 * the local database they were copied from does not have them yet, so that
 * the suite does not depend on which migrations were applied there.
 */
export async function addTextCheckColumns(client: Sql, tables: readonly string[]): Promise<void> {
  for (const table of tables) {
    await client`
      ALTER TABLE ${client(table)}
        ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
        ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
        ADD COLUMN IF NOT EXISTS content_check_categories text[],
        ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
  }
}

/**
 * The hash the text check records for the text that `expression`, a piece of
 * SQL, yields: what a fixture stores beside a `passed` verdict so that the
 * row counts as checked. It is written apart from the hash the queries under
 * test build, so that a DB suite notices when that one changes.
 */
export function checkedTextHash(client: Sql, expression: string) {
  return client.unsafe(`encode(sha256(convert_to(${expression}, 'UTF8')), 'hex')`);
}
