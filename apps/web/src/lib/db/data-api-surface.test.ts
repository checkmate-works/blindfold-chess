/**
 * Guard on what the deploy SQL lets the client roles reach over the Data API.
 *
 * The app never reads or writes a table through the Supabase JS client — that
 * client is used only for `auth` and `storage`. Every table read and write goes
 * through Drizzle on a BYPASSRLS connection, so RLS policies never run for
 * application traffic. What a privilege held by `anon` or `authenticated`
 * governs is the parallel door: anyone holding the publishable key (which
 * ships in both apps) can call PostgREST with it, signed in or not.
 *
 * So the client roles hold nothing on `public`. A write let an author restore
 * moderated content or set columns the Server Actions validate; a read served
 * rows the server's visibility rules hide (a private profile's posts, a
 * leaderboard opt-out, interview answers shown only to their author). RLS
 * stays enabled with no policy, so a grant re-added by mistake still shows no
 * row.
 *
 * These checks read the SQL text, so they run without a database and fail on
 * the edit that would reopen a door. What they cannot see is the state an
 * existing database carries from earlier deploys; `client-role-surface.db.test.ts`
 * applies the same files to the local database and checks the catalog.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

const SUPABASE_SQL_DIR = join(__dirname, '..', '..', '..', 'drizzle', 'supabase');

const withoutComments = (sql: string) => sql.replace(/--[^\n]*/g, '');

const grantsSql = withoutComments(
  readFileSync(join(SUPABASE_SQL_DIR, 'foreign_keys_and_grants.sql'), 'utf-8')
);
const rlsSql = withoutComments(readFileSync(join(SUPABASE_SQL_DIR, 'rls_policies.sql'), 'utf-8'));

/** The `;`-terminated statements of `sql`, trimmed, in file order. */
function statements(sql: string): string[] {
  return sql
    .split(';')
    .map((statement) => statement.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

describe('Data API surface for client roles', () => {
  it('grants nothing to `anon` or `authenticated`', () => {
    const grants = statements(grantsSql).filter(
      (statement) =>
        /^GRANT\b/i.test(statement) && /\b(anon|authenticated|public)\b/i.test(statement)
    );
    expect(grants).toEqual([]);
  });

  // GRANT is additive and the file re-runs against databases earlier deploys
  // granted, so only an explicit REVOKE withdraws what they hold — including
  // column-level grants and tables no statement names.
  it('ends by revoking every privilege on `public`, current and default', () => {
    expect(statements(grantsSql).slice(-4)).toEqual([
      'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated',
      'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated',
      'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated',
      'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated',
    ]);
  });

  it('creates no RLS policy', () => {
    expect(rlsSql).not.toMatch(/\bCREATE\s+POLICY\b/i);
  });

  // The policies earlier deploys created are dropped by name; a renamed table
  // keeps its policies under the old name, which is why some drops name a
  // table's former policies.
  it.each([
    'profiles_select_policy',
    'topic_posts_select',
    'games_select',
    'feed_items_select',
    'user_exp_select_policy',
    'challenge_best_scores_select',
    'user_interview_answers_select',
    'user_follows_select',
  ])('drops the previously deployed %s policy', (name) => {
    expect(rlsSql).toMatch(new RegExp(`DROP POLICY IF EXISTS "${name}" ON "[a-z_]+";`));
  });
});
