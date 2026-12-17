import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { getChallengePlatformStats } from './platform-stats';

// Runs only through `pnpm --filter web test:db`, against a copy of
// `challenge_attempts` in a schema of its own, through a real Drizzle client.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `challenge_platform_stats_test_${randomUUID().replaceAll('-', '')}`;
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

    expect(await getChallengePlatformStats('all', NOW)).toEqual([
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

    const web = (await getChallengePlatformStats('all', NOW)).find((r) => r.platform === 'web');
    expect(web?.started).toBe(1);
  });

  it('narrows to attempts started within the period', async () => {
    await insertAttempt({ platform: 'android', startedAt: daysAgo(3) });
    await insertAttempt({ platform: 'android', startedAt: daysAgo(20) });
    await insertAttempt({ platform: 'android', startedAt: daysAgo(40) });

    const started = async (period: 'all' | '30d' | '7d') =>
      (await getChallengePlatformStats(period, NOW)).find((r) => r.platform === 'android')?.started;
    expect(await started('7d')).toBe(1);
    expect(await started('30d')).toBe(2);
    expect(await started('all')).toBe(3);
  });
});
