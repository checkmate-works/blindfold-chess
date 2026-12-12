import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

/**
 * What the client roles (`anon`, `authenticated`) can reach in a database
 * that has had the deploy SQL applied, checked against the live catalog of the
 * local Supabase rather than against the SQL text.
 *
 * The SQL files under `drizzle/supabase/` are re-applied on every deploy
 * (`scripts/migrate.ts`) to a database that earlier deploys already shaped. A
 * policy or grant that a file no longer creates is still there until a
 * statement removes it, so reading the files cannot tell whether a database
 * that once had it ends up without it. This test runs the files, in the order
 * `migrate.ts` does, over whatever the local database holds, inspects the
 * result, and rolls everything back. It changes nothing it leaves behind, and
 * it does not depend on which branch last migrated the shared local database.
 *
 * `scheduled_jobs.sql` is left out: it only schedules pg_cron jobs and touches
 * no privilege or policy.
 */

const SUPABASE_SQL_DIR = join(__dirname, '..', '..', '..', 'drizzle', 'supabase');
const DEPLOY_SQL_FILES = [
  'custom_access_token_hook.sql',
  'foreign_keys_and_grants.sql',
  'rls_policies.sql',
  'storage_setup.sql',
];

const client = postgres(LOCAL_DATABASE_URL, { max: 1, connect_timeout: 3, onnotice: () => {} });

class Rollback extends Error {}

/** Applies the deploy SQL, hands the transaction to `inspect`, then rolls back. */
async function withDeploySqlApplied(
  inspect: (tx: postgres.TransactionSql) => Promise<void>
): Promise<void> {
  try {
    await client.begin(async (tx) => {
      for (const file of DEPLOY_SQL_FILES) {
        await tx.unsafe(readFileSync(join(SUPABASE_SQL_DIR, file), 'utf8'));
      }
      await inspect(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

/** Runs `run` as a signed-in `userId`, the way PostgREST and Storage do. */
async function asAuthenticated<T>(
  tx: postgres.TransactionSql,
  userId: string,
  run: () => Promise<T>
): Promise<T> {
  await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true)`;
  await tx`SET LOCAL ROLE authenticated`;
  try {
    return await run();
  } finally {
    await tx`RESET ROLE`;
  }
}

afterAll(async () => {
  await client.end();
});

describe('client-role surface after the deploy SQL', () => {
  it('gives client roles no write policy on Storage objects', async () => {
    await withDeploySqlApplied(async (tx) => {
      const rows = await tx<{ policyname: string; cmd: string }[]>`
        SELECT policyname, cmd FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd <> 'SELECT'
        ORDER BY policyname`;
      expect(rows).toEqual([]);
    });
  });

  it.each(['avatars', 'post-images'])(
    'does not let anyone list or download through the %s bucket',
    async (bucket) => {
      const memberId = randomUUID();
      const name = `${memberId}/${randomUUID()}/${randomUUID()}.webp`;
      await withDeploySqlApplied(async (tx) => {
        await tx`INSERT INTO storage.objects (bucket_id, name, owner_id)
          VALUES (${bucket}, ${name}, ${memberId})`;

        await tx`SET LOCAL ROLE anon`;
        const listed = await tx`SELECT name FROM storage.objects WHERE bucket_id = ${bucket}`;
        await tx`RESET ROLE`;
        const listedByOwner = await asAuthenticated(
          tx,
          memberId,
          () => tx`SELECT name FROM storage.objects WHERE bucket_id = ${bucket}`
        );

        expect(listed).toHaveLength(0);
        expect(listedByOwner).toHaveLength(0);
      });
    }
  );

  it('leaves client roles no privilege on any table or column in public', async () => {
    await withDeploySqlApplied(async (tx) => {
      const tables = await tx<{ relation: string; role: string; privilege: string }[]>`
        SELECT c.relname AS relation, r.role, p.privilege
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role)
        CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
          ('REFERENCES'), ('TRIGGER')) AS p(privilege)
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
          AND has_table_privilege(r.role, c.oid, p.privilege)
        ORDER BY 1, 2, 3`;
      const columns = await tx<{ relation: string; column: string }[]>`
        SELECT c.relname AS relation, a.attname AS column
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role)
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
          AND has_column_privilege(r.role, c.oid, a.attnum, 'SELECT')
        ORDER BY 1, 2`;

      expect(tables).toEqual([]);
      expect(columns).toEqual([]);
    });
  });

  it('refuses a client-role read of a public table at the privilege check', async () => {
    await withDeploySqlApplied(async (tx) => {
      await tx`SET LOCAL ROLE anon`;
      await expect(tx`SELECT id FROM profiles LIMIT 1`).rejects.toThrow(
        /permission denied for table profiles/
      );
    });
  });

  it('keeps RLS enabled with no policy on every table in public', async () => {
    await withDeploySqlApplied(async (tx) => {
      const withoutRls = await tx<{ relname: string }[]>`
        SELECT c.relname FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
        ORDER BY 1`;
      const policies = await tx<{ tablename: string; policyname: string }[]>`
        SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'
        ORDER BY 1, 2`;

      // A table missing here was added without an entry in rls_policies.sql.
      expect(withoutRls).toEqual([]);
      expect(policies).toEqual([]);
    });
  });

  it('creates new public tables with no client-role privilege', async () => {
    await withDeploySqlApplied(async (tx) => {
      await tx`CREATE TABLE public.client_role_surface_probe (id int)`;
      const held = await tx<{ role: string }[]>`
        SELECT r.role FROM (VALUES ('anon'), ('authenticated')) AS r(role)
        WHERE has_table_privilege(r.role, 'public.client_role_surface_probe',
          'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')`;
      expect(held).toEqual([]);
    });
  });
});
