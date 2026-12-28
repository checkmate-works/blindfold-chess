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
