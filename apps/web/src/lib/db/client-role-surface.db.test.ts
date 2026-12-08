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

  it('does not let anyone list the avatars bucket', async () => {
    const memberId = randomUUID();
    await withDeploySqlApplied(async (tx) => {
      await tx`INSERT INTO storage.objects (bucket_id, name, owner_id)
        VALUES ('avatars', ${`${memberId}/avatar.webp`}, ${memberId})`;

      await tx`SET LOCAL ROLE anon`;
      const listed = await tx`SELECT name FROM storage.objects WHERE bucket_id = 'avatars'`;
      await tx`RESET ROLE`;
      const listedByMember = await asAuthenticated(
        tx,
        memberId,
        () => tx`SELECT name FROM storage.objects WHERE bucket_id = 'avatars'`
      );

      expect(listed).toHaveLength(0);
      expect(listedByMember).toHaveLength(0);
    });
  });

  it('does not let an author delete the image of their live post through Storage', async () => {
    const authorId = randomUUID();
    const postId = randomUUID();
    const name = `${authorId}/${postId}/${randomUUID()}.webp`;
    await withDeploySqlApplied(async (tx) => {
      // A live post with an attachment row, so the bucket's SELECT policy
      // shows the object and only a DELETE policy stands in the way.
      await tx`INSERT INTO topic_posts (id, topic_type, topic_key, content)
        VALUES (${postId}, 'square', 'e4', 'probe')`;
      await tx`INSERT INTO post_image_attachments
          (post_id, storage_path, content_type, file_size, width, height)
        VALUES (${postId}, ${name}, 'image/webp', 4, 1, 1)`;
      await tx`INSERT INTO storage.objects (bucket_id, name, owner_id)
        VALUES ('post-images', ${name}, ${authorId})`;
      // The Storage API sets this on its own connections; without it a
      // trigger refuses any DELETE before the policies are consulted.
      await tx`SELECT set_config('storage.allow_delete_query', 'true', true)`;

      const deleted = await asAuthenticated(
        tx,
        authorId,
        () => tx`DELETE FROM storage.objects WHERE bucket_id = 'post-images' AND name = ${name}`
      );

      expect(deleted.count).toBe(0);
    });
  });
});
