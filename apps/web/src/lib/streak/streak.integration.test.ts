import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import * as schema from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { recordActivityDay } from './activity-days';
import { claimDueReminders } from './claim-due-reminders';

// Never load app credentials. Only isolated tables on local Supabase are used.
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  db: undefined,
}));

const schemaName = `streak_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const database = drizzle(client, { schema });
const userId = randomUUID();
const claim = (instant: string) => claimDueReminders(database, sql`${instant}::timestamptz`);

// eslint-disable-next-line turbo/no-undeclared-env-vars -- Explicit local-only DB test opt-in
describe.skipIf(process.env.RUN_STREAK_DB_TESTS !== '1')('streak persistence in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    // Simulate permissive Supabase defaults before applying the actual migration.
    await client`ALTER DEFAULT PRIVILEGES IN SCHEMA ${client(schemaName)}
      GRANT ALL ON TABLES TO anon, authenticated`;
    await client.begin(async (tx) => {
      await tx.unsafe(readFileSync('drizzle/20261204173939_create_streak_tables.sql', 'utf8'));
    });
    await client`CREATE TABLE profiles (id uuid PRIMARY KEY, deleted_at timestamptz, banned_at timestamptz)`;
  });

  beforeEach(async () => {
    await client`TRUNCATE user_activity_days, user_streak_preferences, push_tokens, profiles`;
    await client`INSERT INTO profiles (id) VALUES (${userId})`;
    await client`INSERT INTO user_streak_preferences
      (user_id, reminder_enabled, reminder_local_time, time_zone)
      VALUES (${userId}, true, '23:45', 'Asia/Tokyo')`;
    await client`INSERT INTO push_tokens (user_id, platform, expo_push_token, locale)
      VALUES (${userId}, 'ios', 'ExponentPushToken[test]', 'ja')`;
  });

  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('creates private tables before any later Supabase setup runs', async () => {
    const tables = ['user_activity_days', 'user_streak_preferences', 'push_tokens'];
    for (const table of tables) {
      const name = `${schemaName}.${table}`;
      const [row] = await client`SELECT relrowsecurity FROM pg_class WHERE oid = ${name}::regclass`;
      expect(row.relrowsecurity).toBe(true);
      for (const role of ['anon', 'authenticated']) {
        const [privileges] = await client`SELECT has_table_privilege(
          ${role}, ${name}, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
        ) AS allowed`;
        expect(privileges.allowed).toBe(false);
      }
    }
  });

  it('records the scheduled date after midnight and does not send it twice', async () => {
    expect(await claim('2026-12-07T00:00:00+09:00')).toEqual([userId]);
    expect(
      await client`SELECT to_char(last_reminded_on, 'YYYY-MM-DD') AS day FROM user_streak_preferences`
    ).toEqual([{ day: '2026-12-06' }]);
    expect(await claim('2026-12-07T00:15:00+09:00')).toEqual([]);
    expect(await claim('2026-12-07T23:45:00+09:00')).toEqual([userId]);
  });

  it('does not send before the chosen time or outside the grace window', async () => {
    expect(await claim('2026-12-06T23:30:00+09:00')).toEqual([]);
    expect(await claim('2026-12-07T00:45:00+09:00')).toEqual([]);
    expect(await claim('2026-12-07T00:44:00+09:00')).toEqual([userId]);
  });

  it('checks practice on the scheduled date after midnight', async () => {
    await client`INSERT INTO user_activity_days (user_id, local_date, time_zone)
      VALUES (${userId}, '2026-12-06', 'Asia/Tokyo')`;
    expect(await claim('2026-12-07T00:00:00+09:00')).toEqual([]);
  });

  it('claims only once when two jobs overlap', async () => {
    const claims = await Promise.all([
      claim('2026-12-07T00:00:00+09:00'),
      claim('2026-12-07T00:00:00+09:00'),
    ]);
    expect(claims.flat()).toEqual([userId]);
  });

  it('does not reclaim an earlier date after a timezone change', async () => {
    await client`UPDATE user_streak_preferences SET last_reminded_on = '2026-12-07'`;
    expect(await claim('2026-12-07T00:00:00+09:00')).toEqual([]);
  });

  it('catches a skipped spring-forward time and claims a repeated autumn time once', async () => {
    await client`UPDATE user_streak_preferences SET time_zone = 'America/New_York', reminder_local_time = '02:30'`;
    expect(await claim('2026-03-08T07:00:00Z')).toEqual([userId]);
    await client`UPDATE user_streak_preferences SET reminder_local_time = '01:30'`;
    expect(await claim('2026-11-01T05:30:00Z')).toEqual([userId]);
    expect(await claim('2026-11-01T06:30:00Z')).toEqual([]);
  });

  it.each(['deleted_at', 'banned_at'] as const)('excludes members with %s', async (column) => {
    await client`UPDATE profiles SET ${client(column)} = now()`;
    expect(await claim('2026-12-06T23:45:00+09:00')).toEqual([]);
  });

  it('leaves disabled reminders and members without a device unclaimed', async () => {
    await client`UPDATE user_streak_preferences SET reminder_enabled = false`;
    expect(await claim('2026-12-06T23:45:00+09:00')).toEqual([]);
    await client`UPDATE user_streak_preferences SET reminder_enabled = true`;
    await client`DELETE FROM push_tokens`;
    expect(await claim('2026-12-06T23:45:00+09:00')).toEqual([]);
  });

  it('does not use the saved reminder zone when the practice zone is unknown', async () => {
    await database.transaction(async (tx) => {
      await recordActivityDay(tx, userId, null);
      await recordActivityDay(tx, userId, 'Mars/Olympus_Mons');
    });
    expect(await client`SELECT * FROM user_activity_days`).toHaveLength(0);
  });

  it('records explicit UTC once and rolls the day back with its transaction', async () => {
    await expect(
      database.transaction(async (tx) => {
        await recordActivityDay(tx, userId, 'UTC');
        throw new Error('grant failed');
      })
    ).rejects.toThrow('grant failed');
    expect(await client`SELECT * FROM user_activity_days`).toHaveLength(0);
    await database.transaction(async (tx) => {
      await recordActivityDay(tx, userId, 'UTC');
      await recordActivityDay(tx, userId, 'UTC');
    });
    expect(await client`SELECT time_zone FROM user_activity_days`).toEqual([{ time_zone: 'UTC' }]);
  });
});
