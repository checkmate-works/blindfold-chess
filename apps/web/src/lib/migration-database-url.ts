/**
 * The connection string schema work (migrations, seeds, drizzle-kit) uses, or
 * undefined when none is configured. In order:
 *
 * - `POSTGRES_URL_NON_POOLING`: Supavisor's session pooler, one pinned backend
 *   per connection, which is what schema work wants.
 * - `POSTGRES_URL`: the transaction pooler, as a fallback.
 * - `DATABASE_URL`: set by hand.
 *
 * An empty value counts as unset. Read when called, so a script that loads an
 * env file first sees its values.
 *
 * Kept free of imports so that `drizzle.config.ts` and `scripts/*.ts` can load
 * it by relative path without dragging in the app.
 */
export function migrationDatabaseUrl(): string | undefined {
  return (
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    undefined
  );
}
