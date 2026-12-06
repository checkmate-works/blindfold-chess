/**
 * A private member's name must not reach anyone but themselves
 * (`ProfileVisibility` in `@/lib/users/profile-visibility`). The author joins
 * get that from `presentableProfileJoinOn`; a join onto `profiles` written
 * any other way gets nothing, and still renders a plausible page — with the
 * private member's name on it. The scan below is what notices one.
 */
import { PgDialect } from 'drizzle-orm/pg-core';
import fg from 'fast-glob';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isPresentableProfile } from './profile-select';

const webRoot = join(__dirname, '..', '..', '..');

/**
 * Joins onto `profiles` that do not go through `presentableProfileJoinOn`,
 * each with how it keeps private members out.
 */
const OTHER_PROFILE_JOINS: Record<string, string> = {
  'src/app/[locale]/(protected)/mypage/(confirmed)/following/page.tsx':
    'filtered by profilePresentable',
  'src/app/[locale]/(public)/u/[username]/followers/_lib/queries.ts':
    'filtered by profilePresentable',
  'src/app/_lib/sitemap/problems.ts': 'filtered by profilePresentable',
  'src/app/[locale]/(public)/leaderboard/exp/_actions/getExpLeaderboard.ts':
    'keeps the row, selects maskedSocialAuthorColumns()',
  'src/lib/db/challenge-queries.ts': 'keeps the row, selects maskedSocialAuthorColumns()',
  'src/lib/db/announcement-likes.ts': 'admin-only likers list',
};

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('isPresentableProfile', () => {
  it('requires a live, public profile', () => {
    const { sql, params } = new PgDialect().sqlToQuery(isPresentableProfile());

    expect(sql).toContain('"deleted_at" is null');
    expect(sql).toContain('"profile_visibility" = $1');
    expect(params).toEqual(['public']);
  });
});

describe('joins onto profiles', () => {
  it('go through presentableProfileJoinOn unless listed with a reason', async () => {
    const files = await fg('src/**/*.{ts,tsx}', {
      cwd: webRoot,
      absolute: true,
      ignore: ['**/*.test.{ts,tsx}', '**/__tests__/**', 'src/app/admin/**'],
    });

    const joins = files.flatMap((file) =>
      stripComments(readFileSync(file, 'utf8'))
        .split('\n')
        .filter((line) => /Join\(\s*profiles\s*,/.test(line))
        .map((line) => ({ file: relative(webRoot, file), line: line.trim() }))
    );

    // Guards the scan itself: with nothing found, the check below would pass
    // on an empty list after the helper or the table were renamed.
    expect(joins.length).toBeGreaterThan(0);

    const unchecked = joins.filter(
      ({ file, line }) => !line.includes('presentableProfileJoinOn') && !OTHER_PROFILE_JOINS[file]
    );
    expect(
      unchecked,
      'A join onto `profiles` would show a private member by name. Attach an author with `presentableProfileJoinOn`; if the row must stay (a ranking), select `maskedSocialAuthorColumns()`, or filter a list of people with `profilePresentable` — then list the file in OTHER_PROFILE_JOINS with which it is.'
    ).toEqual([]);
  });
});
