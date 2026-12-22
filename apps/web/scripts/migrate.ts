import dotenv from 'dotenv';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { readFileSync } from 'fs';
import { setDefaultResultOrder } from 'node:dns';
import { dirname, join } from 'path';
import postgres from 'postgres';
import { fileURLToPath } from 'url';

// By relative path, as the other build scripts import from src/
// (drizzle.config.ts, dev-seed.ts).
import { type JournalEntry, readJournal } from '../src/lib/db/migrations/journal';
import { describeSkipped, migrationTarget, planMigrationRun } from '../src/lib/db/migrations/order';
import { LOCAL_SUPABASE_DB_PORT, LOCAL_SUPABASE_POOLER_PORT } from '../src/lib/local-supabase';
import { migrationDatabaseUrl } from '../src/lib/migration-database-url';

// Vercel's build containers have no IPv6 route, but the Supabase DB host can
// resolve to an IPv6 address first, failing the migration with ENETUNREACH
// (issue #54). Prefer IPv4 in this process; prebuild-db.ts runs this script
// as a child, so the setting must live here, not in the parent.
setDefaultResultOrder('ipv4first');

dotenv.config({ path: ['.env.local', '.env'] });

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Connection-path policy (issue #94, decided 2026-08).
 *
 * Migrations prefer POSTGRES_URL_NON_POOLING — the Supavisor SESSION pooler
 * (pooler.supabase.com:5432), synced by the Supabase-Vercel integration —
 * over POSTGRES_URL (transaction pooler, 6543). Session mode pins one
 * backend per connection, which is what DDL wants.
 *
 * Deliberately NOT used: Supabase's Direct endpoint. For this project it is
 * IPv6-only and Vercel build containers have no IPv6 route (ENETUNREACH,
 * issue #54). The Dedicated IPv4 add-on (~$4/mo) would fix that, but a
 * migration path fully isolated from app traffic isn't worth paying for
 * while sharing the session pooler works:
 *   - max: 1 below — migrations occupy a single Pool Size slot, so
 *     contention with runtime traffic exists only when the pooler is
 *     completely full.
 *   - Failure is benign: the build fails, the previous deployment keeps
 *     serving, and redeploying is the retry. Drizzle's migration journal
 *     makes reruns idempotent (applied migrations are skipped).
 *     It decides "applied" by comparing each migration's `when` with the
 *     newest applied `created_at`, so an unapplied migration with an older
 *     `when` would be skipped too; `checkMigrationOrder` stops the run before
 *     anything is applied when that is the case.
 * Buy the add-on and switch to Direct only if migration-caused build
 * failures are actually observed.
 *
 * Two caveats:
 *   - turbo.json's Strict Environment Mode must keep POSTGRES_URL_NON_POOLING
 *     in the build task's `env` allowlist; dropping it silently falls this
 *     script back to the transaction pooler (that was the state until
 *     2026-08 — see issue #94 for the history).
 *   - CREATE INDEX CONCURRENTLY still cannot run here regardless of the
 *     connection path: the Drizzle migrator wraps migrations in
 *     transactions. Run such statements out-of-band instead.
 */
const connectionString = migrationDatabaseUrl();

if (!connectionString) {
  console.log('No database connection configured. Skipping migration.');
  process.exit(0);
}

// prepare: false is required for Supabase Connection Pooler (Transaction mode / PgBouncer)
// max: 1 to avoid connection pool issues during migration
const client = postgres(connectionString, { prepare: false, max: 1 });
const db = drizzle(client);

const MIGRATIONS_FOLDER = './drizzle';

/**
 * Applies migrations the migrator would skip, on the local database only.
 *
 * The local Supabase stack is shared by every worktree, so another branch's
 * newer migration being applied first is the normal state there, and without
 * this flag the only ways out would be rebuilding the database (wiping every
 * other worktree's state) or applying the SQL by hand. Production and Preview
 * refuse it: applying out of order would run migrations there in an order no
 * one has tried, and a Preview environment variable may point at production
 * by mistake.
 */
const applySkipped = process.argv.includes('--apply-skipped');

// What counts as the local database is decided, and tested, in
// `migrationTarget`: no VERCEL_ENV, a loopback host, and one of the local
// stack's two Postgres ports (direct and pooler).
const target = migrationTarget(connectionString, process.env.VERCEL_ENV, [
  LOCAL_SUPABASE_DB_PORT,
  LOCAL_SUPABASE_POOLER_PORT,
]);

async function exitWithError(message: string): Promise<never> {
  console.error(message);
  await client.end();
  process.exit(1);
}

/** Every `created_at` in `drizzle.__drizzle_migrations`; none before the first migration. */
async function readAppliedWhens(): Promise<number[]> {
  const [{ present }] =
    await client`select to_regclass('drizzle.__drizzle_migrations') is not null as present`;
  if (!present) return [];
  const rows = await client`select created_at from drizzle.__drizzle_migrations`;
  // postgres.js returns bigint columns as strings.
  return rows.map((row) => Number(row.created_at));
}

/**
 * Before `migrate()`: refuses to run when the migrator would skip a journal
 * entry, because the migrator reads only the newest `created_at` and silently
 * passes over any unapplied migration that is not newer. Exiting here
 * applies nothing, so the database is unchanged, the build fails, and the
 * previous deployment keeps serving. Warning and continuing would ship code
 * that expects schema the database does not have; applying the skipped
 * migrations ourselves in production would run them in an order never tried
 * locally. Only the local database accepts `--apply-skipped`.
 */
async function checkMigrationOrder(journal: JournalEntry[]) {
  const applied = await readAppliedWhens();
  const { skipped } = planMigrationRun(journal, applied);
  if (skipped.length === 0) return;
  if (!applySkipped) {
    await exitWithError(describeSkipped(skipped, Math.max(...applied), target));
  }
  await applySkippedMigrations(journal, skipped);
}

/**
 * `--apply-skipped` on the local database: runs each skipped migration's
 * statements in journal order inside one transaction and records it the
 * way the migrator does (hash and `when`), so the following `migrate()` and
 * later runs treat it as applied.
 */
async function applySkippedMigrations(journal: JournalEntry[], skipped: JournalEntry[]) {
  const skippedTags = new Set(skipped.map((entry) => entry.tag));
  // readMigrationFiles walks the same journal, so its list lines up with `journal`.
  const files = readMigrationFiles({ migrationsFolder: MIGRATIONS_FOLDER });
  const toApply = journal
    .map((entry, position) => ({ tag: entry.tag, migration: files[position] }))
    .filter(({ tag }) => skippedTags.has(tag));
  await client.begin(async (tx) => {
    for (const { migration } of toApply) {
      for (const statement of migration.sql) {
        if (statement.trim() !== '') await tx.unsafe(statement);
      }
      await tx`insert into drizzle.__drizzle_migrations (hash, created_at) values (${migration.hash}, ${migration.folderMillis})`;
    }
  });
  for (const { tag } of toApply) console.log(`Applied skipped migration ${tag} (--apply-skipped).`);
}

/**
 * After `migrate()`: every journal entry must now have a row. A missing one
 * means the migrator chose differently from `planMigrationRun`; the
 * behaviour is pinned by `src/lib/db/migrations/migrator-contract.test.ts`.
 *
 * Called last, after the Supabase-specific SQL. By then `migrate()` has
 * committed whatever it did apply, so failing straight after it would leave
 * the tables those migrations created without their grants and RLS policies
 * until someone fixed the journal. Failing at the end still fails the build.
 */
async function checkEveryMigrationApplied(journal: JournalEntry[]) {
  const applied = new Set(await readAppliedWhens());
  const missing = journal.filter((entry) => !applied.has(entry.when));
  if (missing.length === 0) return;
  await exitWithError(
    [
      'The migrator did not apply these migrations as expected (no row in drizzle.__drizzle_migrations):',
      ...missing.map((entry) => `  - ${entry.tag} (when ${entry.when})`),
      "drizzle-orm's choice of migrations may have changed; see src/lib/db/migrations/migrator-contract.test.ts.",
    ].join('\n')
  );
}

async function isSupabaseEnvironment(): Promise<boolean> {
  const result = await client`SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin'`;
  return result.length > 0;
}

async function runAuthHook() {
  const hookSql = readFileSync(
    join(__dirname, '..', 'drizzle', 'supabase', 'custom_access_token_hook.sql'),
    'utf-8'
  );
  await client.unsafe(hookSql);
}

async function runForeignKeysAndGrants() {
  const sql = readFileSync(
    join(__dirname, '..', 'drizzle', 'supabase', 'foreign_keys_and_grants.sql'),
    'utf-8'
  );
  await client.unsafe(sql);
}

async function runRlsPolicies() {
  const rlsSql = readFileSync(
    join(__dirname, '..', 'drizzle', 'supabase', 'rls_policies.sql'),
    'utf-8'
  );
  await client.unsafe(rlsSql);
}

async function runStorageSetup() {
  const sql = readFileSync(
    join(__dirname, '..', 'drizzle', 'supabase', 'storage_setup.sql'),
    'utf-8'
  );
  await client.unsafe(sql);
}

async function runScheduledJobs() {
  const sql = readFileSync(
    join(__dirname, '..', 'drizzle', 'supabase', 'scheduled_jobs.sql'),
    'utf-8'
  );
  await client.unsafe(sql);
}

async function main() {
  if (applySkipped && target !== 'local') {
    await exitWithError(
      `--apply-skipped is accepted only for the local database (a loopback host on the local Supabase stack's port, with VERCEL_ENV unset); this target is ${target}. Applying migrations out of order there would run them in an order never tried locally.`
    );
  }

  console.log('Running migrations...');
  const journal = readJournal(MIGRATIONS_FOLDER);
  // Layer 3 of the ordering checks: compare the journal with what this
  // database has applied, before migrate() can skip anything.
  await checkMigrationOrder(journal);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  console.log('Migrations complete!');

  if (await isSupabaseEnvironment()) {
    console.log('Supabase environment detected. Applying custom access token hook...');
    await runAuthHook();
    console.log('Auth hook applied!');

    console.log('Applying foreign keys and grants...');
    await runForeignKeysAndGrants();
    console.log('Foreign keys and grants applied!');

    console.log('Applying RLS policies...');
    await runRlsPolicies();
    console.log('RLS policies applied!');

    console.log('Applying storage setup...');
    await runStorageSetup();
    console.log('Storage setup applied!');

    console.log('Applying scheduled jobs...');
    await runScheduledJobs();
    console.log('Scheduled jobs applied!');
  } else {
    console.log('Local environment detected. Skipping Supabase-only setup.');
  }

  await checkEveryMigrationApplied(journal);
  await client.end();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
