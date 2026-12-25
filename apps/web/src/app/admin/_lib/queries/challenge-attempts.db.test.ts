import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { getChallengeAttemptDays, getChallengePlatformTotals } from './challenge-attempts';

// Runs only through `pnpm --filter web test:db`, against a copy of
// `challenge_attempts` in a schema of its own, through a real Drizzle client.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `challenge_attempts_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
  onnotice: () => {},
});

const NOW = new Date('2027-01-31T12:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const daysAgo = (days: number) => minutesAgo(days * 24 * 60);

type Fixture = {
  platform?: string;
  startedAt?: Date;
  outcome?: 'recorded' | 'unrecorded' | 'implausible_speed' | null;
  answers?: unknown[];
};

/** Inserts an attempt; without `platform` the column is left to its DEFAULT. */
async function insertAttempt({
  platform,
  startedAt = daysAgo(2),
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

describe('challenge platform statistics in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE challenge_attempts (LIKE public.challenge_attempts INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE challenge_attempts`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('counts started, finished and recorded attempts per platform, with a row for every platform', async () => {
    await insertAttempt({ platform: 'web', outcome: 'recorded' });
    await insertAttempt({ platform: 'web', outcome: 'unrecorded' });
    await insertAttempt({ platform: 'web' });
    await insertAttempt({ platform: 'ios', outcome: 'implausible_speed' });
    await insertAttempt({ platform: 'app_unknown', outcome: 'recorded' });
    await insertAttempt();

    expect(await getChallengePlatformTotals(NOW)).toEqual([
      { platform: 'web', started: 3, finished: 2, recorded: 1 },
      { platform: 'ios', started: 1, finished: 1, recorded: 0 },
      { platform: 'android', started: 0, finished: 0, recorded: 0 },
      { platform: 'app_unknown', started: 1, finished: 1, recorded: 1 },
      { platform: 'untracked', started: 1, finished: 0, recorded: 0 },
    ]);
  });

  it('leaves out an attempt that can still be finished', async () => {
    await insertAttempt({ platform: 'web', startedAt: minutesAgo(9) });
    await insertAttempt({ platform: 'web', startedAt: minutesAgo(11) });

    const web = (await getChallengePlatformTotals(NOW)).find((r) => r.platform === 'web');
    expect(web?.started).toBe(1);
  });

  it('counts per UTC day, both ends of the range included', async () => {
    const start = new Date('2027-01-10T00:00:00Z');
    const end = new Date('2027-01-11T23:59:59.999Z');
    await insertAttempt({ platform: 'ios', startedAt: new Date('2027-01-09T23:59:59Z') });
    await insertAttempt({ platform: 'ios', startedAt: start, outcome: 'recorded' });
    await insertAttempt({ platform: 'ios', startedAt: new Date('2027-01-10T23:59:59Z') });
    await insertAttempt({ platform: 'web', startedAt: new Date('2027-01-11T23:59:59Z') });
    await insertAttempt({ platform: 'web', startedAt: new Date('2027-01-12T00:00:00Z') });

    const days = await getChallengeAttemptDays(start, end, NOW);
    expect(days.sort((a, b) => a.date.localeCompare(b.date))).toEqual([
      { platform: 'ios', date: '2027-01-10', started: 2, finished: 1, recorded: 1 },
      { platform: 'web', date: '2027-01-11', started: 1, finished: 0, recorded: 0 },
    ]);
  });
});
