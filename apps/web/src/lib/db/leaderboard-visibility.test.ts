/**
 * The leaderboards list neither a player who opted out nor a suspended
 * account, and the two conditions travel together.
 *
 * The drizzle rankings compose `listedOnLeaderboard()`. The raw-SQL ones read
 * `profiles` under an alias and compose `listedOnLeaderboardPSql()`: a query
 * that wrote the condition itself could drop one half unnoticed and still
 * return a plausible board, with a suspended account back on it. The last
 * test scans for that.
 */
import { PgDialect } from 'drizzle-orm/pg-core';
import fg from 'fast-glob';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { listedOnLeaderboard, listedOnLeaderboardPSql } from './leaderboard-visibility';

const webRoot = join(__dirname, '..', '..', '..');

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('listedOnLeaderboard', () => {
  it('requires both no opt-out and no suspension', () => {
    const { sql, params } = new PgDialect().sqlToQuery(listedOnLeaderboard()!);

    expect(sql).toContain('"hidden_from_leaderboard" = $1');
    expect(sql).toContain('"banned_at" is null');
    expect(sql).toContain(' and ');
    expect(params).toEqual([false]);
  });

  it('has a raw-SQL spelling with both conditions', () => {
    const { sql } = new PgDialect().sqlToQuery(listedOnLeaderboardPSql());

    expect(sql).toBe('(NOT p.hidden_from_leaderboard AND p.banned_at IS NULL)');
  });

  it('is not spelled out again by a raw-SQL ranking', async () => {
    const files = await fg('src/**/*.{ts,tsx}', {
      cwd: webRoot,
      absolute: true,
      ignore: ['**/*.test.{ts,tsx}', '**/__tests__/**'],
    });

    const spelledOutIn = files
      .filter((file) =>
        /NOT\s+\w+\.hidden_from_leaderboard/.test(stripComments(readFileSync(file, 'utf8')))
      )
      .map((file) => relative(webRoot, file));

    expect(
      spelledOutIn,
      'A raw-SQL ranking spells out who it lists: compose `listedOnLeaderboardPSql()` against `profiles p` instead.'
    ).toEqual(['src/lib/db/leaderboard-visibility.ts']);
  });
});
