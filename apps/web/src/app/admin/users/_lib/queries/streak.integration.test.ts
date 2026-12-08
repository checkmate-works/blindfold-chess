import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import * as schema from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { fetchStreakSnapshots, fetchTimeZoneCountries } from './streak';

// Never load app credentials. Only isolated tables on local Supabase are used.
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  db: undefined,
}));

const schemaName = `admin_streak_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 2,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const database = drizzle(client, { schema });
const userId = randomUUID();
const snapshotAt = async (instant: string) =>
  (await fetchStreakSnapshots([userId], database, sql`${instant}::timestamptz`)).get(userId);
const practise = (localDate: string, timeZone: string) =>
  client`INSERT INTO user_activity_days (user_id, local_date, time_zone)
    VALUES (${userId}, ${localDate}, ${timeZone})`;

// eslint-disable-next-line turbo/no-undeclared-env-vars -- Explicit local-only DB test opt-in
describe.skipIf(process.env.RUN_STREAK_DB_TESTS !== '1')('admin streak snapshots', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client.begin(async (tx) => {
      await tx.unsafe(readFileSync('drizzle/20261204173939_create_streak_tables.sql', 'utf8'));
    });
  });

  beforeEach(async () => {
    await client`TRUNCATE user_activity_days, user_streak_preferences`;
  });

  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('leaves out a member who never practised', async () => {
    expect(await snapshotAt('2026-12-06T12:00:00Z')).toBeUndefined();
  });

  it('counts the current and longest run with the same rules as the app', async () => {
    for (const day of ['2026-11-01', '2026-11-02', '2026-11-03', '2026-12-04', '2026-12-05']) {
      await practise(day, 'Asia/Tokyo');
    }
    expect(await snapshotAt('2026-12-06T03:00:00Z')).toEqual({
      current: 2,
      longest: 3,
      practiceDays: 5,
      lastPracticeDate: '2026-12-05',
      today: '2026-12-06',
      timeZone: 'Asia/Tokyo',
    });
  });

  it('reads today in the reminder zone before the zone of the latest practice day', async () => {
    await practise('2026-12-05', 'Asia/Tokyo');
    // 2026-12-06 20:00 in New York is already 2026-12-07 in Tokyo, where
    // the streak would have ended.
    const instant = '2026-12-07T01:00:00Z';
    expect(await snapshotAt(instant)).toMatchObject({ current: 0, today: '2026-12-07' });

    await client`INSERT INTO user_streak_preferences (user_id, time_zone)
      VALUES (${userId}, 'America/New_York')`;
    expect(await snapshotAt(instant)).toMatchObject({
      current: 1,
      today: '2026-12-06',
      timeZone: 'America/New_York',
    });
  });

  it('places a travelling member at home, counting only the latest practice days', async () => {
    // 70 days in Seoul, then 55 in Tokyo, then 3 in New York: of the latest
    // 60 days, 55 are in Tokyo, so the older and longer Seoul stay no longer
    // decides the country.
    const start = new Date('2026-08-01T00:00:00Z');
    const day = (n: number) =>
      new Date(start.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    for (let n = 0; n < 128; n++) {
      await practise(day(n), n < 70 ? 'Asia/Seoul' : n < 125 ? 'Asia/Tokyo' : 'America/New_York');
    }
    const summary = (await fetchTimeZoneCountries([userId], database)).get(userId);
    expect(summary).toMatchObject({ primary: 'JP', latest: 'US' });
    expect(summary?.countries).toEqual([
      {
        country: 'KR',
        timeZones: ['Asia/Seoul'],
        days: 70,
        recentDays: 2,
        firstDate: day(0),
        lastDate: day(69),
      },
      {
        country: 'JP',
        timeZones: ['Asia/Tokyo'],
        days: 55,
        recentDays: 55,
        firstDate: day(70),
        lastDate: day(124),
      },
      {
        country: 'US',
        timeZones: ['America/New_York'],
        days: 3,
        recentDays: 3,
        firstDate: day(125),
        lastDate: day(127),
      },
    ]);
  });
});
