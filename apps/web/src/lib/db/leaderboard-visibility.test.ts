/**
 * The leaderboards list neither a player who opted out nor a suspended
 * account, and the two conditions travel together.
 *
 * The drizzle rankings compose `listedOnLeaderboard()`, so they follow it.
 * The raw-SQL rankings read `profiles` under an alias and spell the condition
 * out, which is where one half can be dropped unnoticed: a query that keeps
 * `NOT p.hidden_from_leaderboard` and loses `p.banned_at IS NULL` still
 * returns a plausible board, with a suspended account back on it. The second
 * test scans for that.
 */
import { PgDialect } from 'drizzle-orm/pg-core';
import fg from 'fast-glob';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { listedOnLeaderboard } from './leaderboard-visibility';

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

  it('is spelled out in full by every raw-SQL ranking', async () => {
    const files = await fg('src/**/*.{ts,tsx}', {
      cwd: webRoot,
      absolute: true,
      ignore: ['**/*.test.{ts,tsx}', '**/__tests__/**'],
    });

    const optOutLines = files.flatMap((file) =>
      stripComments(readFileSync(file, 'utf8'))
        .split('\n')
        .filter((line) => /NOT\s+\w+\.hidden_from_leaderboard/.test(line))
        .map((line) => ({ file: relative(webRoot, file), line: line.trim() }))
    );

    // Guards the scan itself: with no line found, the check below would pass
    // on an empty list after a rename of the column or the alias.
    expect(optOutLines.length).toBeGreaterThan(0);

    const missingSuspension = optOutLines.filter(
      ({ line }) => !/\w+\.banned_at IS NULL/.test(line)
    );
    expect(
      missingSuspension,
      'A raw-SQL ranking filters the leaderboard opt-out without the suspension: add `AND p.banned_at IS NULL` beside `NOT p.hidden_from_leaderboard`.'
    ).toEqual([]);
  });
});
