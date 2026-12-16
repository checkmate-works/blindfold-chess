import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { CHALLENGE_ATTEMPT_PLATFORMS } from '@/lib/challenge/attempt-platform';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

// Runs only through `pnpm --filter web test:db`, against a copy of
// `challenge_attempts` in a schema of its own (`LIKE … INCLUDING ALL` copies
// the column DEFAULT and the CHECK constraint the tests are about).
const schemaName = `challenge_platform_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
  onnotice: () => {},
});

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);

type Fixture = {
  platform?: string;
  startedAt?: Date;
  outcome?: 'recorded' | 'unrecorded' | 'implausible_speed' | null;
  answers?: unknown[];
};

/** Inserts an attempt; without `platform` the column is left to its DEFAULT. */
async function insertAttempt({
  platform,
  startedAt = hoursAgo(48),
  outcome = null,
  answers = [{ correct: true }],
}: Fixture = {}): Promise<string> {
  // The platform is a fragment rather than a parameter so that leaving it
  // out really omits the column, as an insert from older code does.
  const [{ id }] = await client`
    INSERT INTO challenge_attempts
      (user_id, menu_type, leaderboard_key, rules_version, settings, questions, state,
       started_at, consumed_at, outcome ${platform === undefined ? client`` : client`, platform`})
    VALUES
      (${randomUUID()}, 'square_colors', 'default', 1, '{}'::jsonb, '["e4", "d5"]'::jsonb,
       ${JSON.stringify({ sequence: answers.length, answers })}::text::jsonb,
       ${startedAt.toISOString()}::timestamptz,
       ${outcome ? startedAt.toISOString() : null}::timestamptz,
       ${outcome} ${platform === undefined ? client`` : client`, ${platform}`})
    RETURNING id`;
  return id;
}

/** The statement a pg_cron job in `scheduled_jobs.sql` runs, pointed at the test schema. */
function scheduledJobStatement(jobName: string): string {
  const sqlFile = readFileSync(
    join(process.cwd(), 'drizzle', 'supabase', 'scheduled_jobs.sql'),
    'utf8'
  );
  const match = new RegExp(`'${jobName}',\\s*'[^']+',\\s*\\$\\$([\\s\\S]*?)\\$\\$`).exec(sqlFile);
  if (!match) throw new Error(`job ${jobName} not found in scheduled_jobs.sql`);
  return match[1].replaceAll('public.challenge_attempts', 'challenge_attempts');
}

describe('challenge_attempts.platform in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE challenge_attempts (LIKE public.challenge_attempts INCLUDING ALL)`;
  });
  beforeEach(async () => {
    await client`TRUNCATE challenge_attempts`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('accepts every platform of the vocabulary', async () => {
    for (const platform of CHALLENGE_ATTEMPT_PLATFORMS) await insertAttempt({ platform });

    const rows = await client`SELECT platform FROM challenge_attempts`;
    expect(rows.map((r) => r.platform).sort()).toEqual([...CHALLENGE_ATTEMPT_PLATFORMS].sort());
  });

  it('refuses a platform outside the vocabulary', async () => {
    await expect(insertAttempt({ platform: 'macos' })).rejects.toThrow(
      /challenge_attempts_chk_platform/
    );
  });

  it('records an insert that names no platform as untracked, as the previous deployment does during a deploy', async () => {
    const id = await insertAttempt();

    const [row] = await client`SELECT platform FROM challenge_attempts WHERE id = ${id}`;
    expect(row.platform).toBe('untracked');
  });

  describe('the retention job for attempts never finished', () => {
    const job = scheduledJobStatement('trim-abandoned-challenge-attempts');

    it('keeps the row, its platform and its progress, and empties the questions and answer log', async () => {
      const id = await insertAttempt({
        platform: 'ios',
        startedAt: hoursAgo(48),
        answers: [{ correct: true }, { correct: false }],
      });

      await client.unsafe(job);

      const [row] = await client`SELECT * FROM challenge_attempts WHERE id = ${id}`;
      expect(row).toMatchObject({
        platform: 'ios',
        questions: [],
        state: { sequence: 2, answers: [] },
        consumed_at: null,
      });
    });

    it('leaves an attempt started within the last day and a finished attempt untouched', async () => {
      const recent = await insertAttempt({ startedAt: hoursAgo(1) });
      const finished = await insertAttempt({
        startedAt: hoursAgo(48),
        outcome: 'recorded',
      });

      await client.unsafe(job);

      const rows = await client`
        SELECT id, questions FROM challenge_attempts WHERE id IN ${client([recent, finished])}`;
      expect(rows.map((r) => r.questions)).toEqual([
        ['e4', 'd5'],
        ['e4', 'd5'],
      ]);
    });
  });
});
