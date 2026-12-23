import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import * as schema from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { getActiveMembers } from './active-members';

// Never load app credentials. Only isolated tables on local Supabase are used.
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  db: undefined,
}));

const schemaName = `admin_active_members_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 2,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const database = drizzle(client, { schema });
const practise = (userId: string, localDate: string, timeZone: string) =>
  client`INSERT INTO user_activity_days (user_id, local_date, time_zone)
    VALUES (${userId}, ${localDate}, ${timeZone})`;

const period = { startDate: '2026-12-08', endDate: '2026-12-10' };
const previous = { startDate: '2026-12-05', endDate: '2026-12-07' };

describe('getActiveMembers', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client.begin(async (tx) => {
      await tx.unsafe(readFileSync('drizzle/20261204173939_create_streak_tables.sql', 'utf8'));
    });
  });

  beforeEach(async () => {
    await client`TRUNCATE user_activity_days`;
  });

  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('is empty when nobody has practised', async () => {
    const { series, locations, recordsSince } = await getActiveMembers(period, previous, database);
    expect(series.total).toBe(0);
    expect(locations.countries).toEqual([]);
    expect(recordsSince).toBeNull();
  });

  it('counts both periods, bounds included, and the first day on record', async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    await practise(a, '2026-12-04', 'Asia/Tokyo');
    await practise(a, '2026-12-05', 'Asia/Tokyo');
    await practise(a, '2026-12-08', 'Asia/Tokyo');
    await practise(b, '2026-12-10', 'Pacific/Apia');
    await practise(b, '2026-12-11', 'Pacific/Apia');

    const { series, locations, recordsSince } = await getActiveMembers(period, previous, database);
    expect(recordsSince).toBe('2026-12-04');
    expect(series.daily).toEqual([
      { date: '2026-12-08', count: 1 },
      { date: '2026-12-09', count: 0 },
      { date: '2026-12-10', count: 1 },
    ]);
    expect(series.previousTotal).toBe(1);
    expect(locations.countries.map((c) => c.country)).toEqual(['JP', 'WS']);
  });
});
