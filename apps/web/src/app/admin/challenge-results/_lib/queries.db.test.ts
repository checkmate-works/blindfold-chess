import { utcRangeBounds } from '@/app/admin/_lib/date-utils';
import { getChallengeAttemptDays, sumAttempts } from '@/app/admin/_lib/queries/challenge-attempts';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { type ChallengeResultListFilters, getChallengeResultListPage } from './queries';

// Runs only through `pnpm --filter web test:db`, against copies of the tables
// in a schema of its own, through a real Drizzle client.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `challenge_results_list_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
  onnotice: () => {},
});

const TABLES = ['challenge_results', 'challenge_attempts', 'profiles', 'moderation_actions'];

const NO_FILTERS: ChallengeResultListFilters = {
  menuType: null,
  leaderboardKey: null,
  userIds: null,
  signal: null,
  maxPaceSeconds: null,
  platform: null,
  startedFrom: null,
  startedTo: null,
  status: 'all',
  sort: 'recent',
};

/** Inserts a result and, unless it is a legacy one, the attempt behind it. */
async function insertResult(
  attempt: { platform: string; startedAt: string } | null,
  { recordedAt = attempt?.startedAt ?? '2027-01-10T12:00:00Z', isRemoved = false } = {}
): Promise<string> {
  const userId = randomUUID();
  const [{ id }] = await client`
    INSERT INTO challenge_results
      (user_id, menu_type, leaderboard_key, score, incorrect_answers, time_taken,
       created_at, deleted_at)
    VALUES
      (${userId}, 'square_colors', 'default', 10, 0, 30, ${recordedAt}::text::timestamptz,
       ${isRemoved ? recordedAt : null}::text::timestamptz)
    RETURNING id`;
  if (attempt) {
    await client`
      INSERT INTO challenge_attempts
        (user_id, menu_type, leaderboard_key, rules_version, settings, questions, state,
         started_at, consumed_at, outcome, platform, challenge_result_id)
      VALUES
        (${userId}, 'square_colors', 'default', 1, '{}'::jsonb, '[]'::jsonb,
         '{"sequence": 0, "answers": []}'::jsonb, ${attempt.startedAt}::text::timestamptz,
         ${recordedAt}::text::timestamptz, 'recorded', ${attempt.platform}, ${id})`;
  }
  return id;
}

async function listIds(filters: Partial<ChallengeResultListFilters>): Promise<string[]> {
  const { rows, totalCount } = await getChallengeResultListPage({ ...NO_FILTERS, ...filters }, 1);
  expect(totalCount).toBe(rows.length);
  return rows.map((row) => row.id).sort();
}

describe('challenge results filtered by their attempt, in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE ${client(TABLES)}`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('keeps the results started on the platform, and drops legacy ones', async () => {
    const ios = await insertResult({ platform: 'ios', startedAt: '2027-01-10T12:00:00Z' });
    const web = await insertResult({ platform: 'web', startedAt: '2027-01-10T12:00:00Z' });
    const legacy = await insertResult(null);

    expect(await listIds({ platform: 'ios' })).toEqual([ios]);
    expect(await listIds({})).toEqual([ios, web, legacy].sort());
  });

  it('dates a result by the start of its attempt, as many as the dashboard counts as recorded', async () => {
    const { start, end } = utcRangeBounds({ startDate: '2027-01-10', endDate: '2027-01-10' });
    await insertResult(
      { platform: 'web', startedAt: '2027-01-09T23:59:00Z' },
      { recordedAt: '2027-01-10T00:01:00Z' }
    );
    const first = await insertResult({ platform: 'web', startedAt: '2027-01-10T00:00:00Z' });
    const overMidnight = await insertResult(
      { platform: 'ios', startedAt: '2027-01-10T23:59:00Z' },
      { recordedAt: '2027-01-11T00:01:00Z' }
    );
    const removed = await insertResult(
      { platform: 'web', startedAt: '2027-01-10T12:00:00Z' },
      { isRemoved: true }
    );
    await insertResult({ platform: 'web', startedAt: '2027-01-11T00:00:00Z' });

    const listed = await listIds({ startedFrom: start, startedTo: end });
    expect(listed).toEqual([first, overMidnight, removed].sort());

    const days = await getChallengeAttemptDays(start, end, new Date('2027-01-31T00:00:00Z'));
    expect(sumAttempts(days).recorded).toBe(listed.length);
  });

  it('takes one end of the period alone', async () => {
    const early = await insertResult({ platform: 'web', startedAt: '2027-01-01T12:00:00Z' });
    const late = await insertResult({ platform: 'web', startedAt: '2027-01-20T12:00:00Z' });
    const middle = new Date('2027-01-10T00:00:00Z');

    expect(await listIds({ startedFrom: middle })).toEqual([late]);
    expect(await listIds({ startedTo: middle })).toEqual([early]);
  });
});
