import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import * as schema from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import type { ActiveRegion } from '../active-region';
import { getActiveMemberIds, getActiveMembers } from './active-members';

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
const act = (userId: string, action: string, at: string) =>
  client`INSERT INTO user_activity_log (user_id, action, created_at) VALUES (${userId}, ${action}, ${at})`;

const period = { startDate: '2026-12-08', endDate: '2026-12-10' };
const previous = { startDate: '2026-12-05', endDate: '2026-12-07' };

describe('getActiveMembers', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client.begin(async (tx) => {
      await tx.unsafe(readFileSync('drizzle/20261204173939_create_streak_tables.sql', 'utf8'));
      // Only the columns the query reads; the real tables bring in too many others.
      const row = 'created_at timestamptz NOT NULL, deleted_at timestamptz';
      await tx.unsafe(`
        CREATE TABLE topic_posts (user_id uuid, ${row});
        CREATE TABLE positions (user_id uuid, ${row});
        CREATE TABLE chunks (user_id uuid, ${row});
        CREATE TABLE games (author_id uuid, ${row});
        CREATE TABLE repertoires (id uuid, user_id uuid, ${row});
        CREATE TABLE repertoire_lines (repertoire_id uuid, ${row});
        CREATE TABLE game_comments (author_id uuid, ${row});
        CREATE TABLE chunk_edit_requests (proposer_id uuid, ${row});
        CREATE TABLE position_edit_requests (proposer_id uuid, ${row});
        CREATE TABLE user_activity_log (user_id uuid, action varchar(50), ${row});
      `);
    });
  });

  beforeEach(async () => {
    await client`TRUNCATE user_activity_days, topic_posts, positions, chunks, games, repertoires,
      repertoire_lines, game_comments, chunk_edit_requests, position_edit_requests,
      user_activity_log`;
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

  describe('contributions', () => {
    // Practice days are on record from before both periods.
    beforeEach(async () => {
      await practise(randomUUID(), '2026-12-01', 'Asia/Tokyo');
    });
    const dailyCounts = async () =>
      (await getActiveMembers(period, previous, database)).series.daily.map((d) => d.count);

    it('counts the author of every kind of content', async () => {
      const at = '2026-12-09T12:00:00Z';
      const course = randomUUID();
      await client`INSERT INTO topic_posts VALUES (${randomUUID()}, ${at})`;
      await client`INSERT INTO positions VALUES (${randomUUID()}, ${at})`;
      await client`INSERT INTO chunks VALUES (${randomUUID()}, ${at})`;
      await client`INSERT INTO games VALUES (${randomUUID()}, ${at})`;
      await client`INSERT INTO repertoires VALUES (${course}, ${randomUUID()}, '2026-01-01')`;
      await client`INSERT INTO repertoire_lines VALUES (${course}, ${at})`;
      await client`INSERT INTO game_comments VALUES (${randomUUID()}, ${at})`;
      await client`INSERT INTO chunk_edit_requests VALUES (${randomUUID()}, ${at})`;
      await client`INSERT INTO position_edit_requests VALUES (${randomUUID()}, ${at})`;
      expect(await dailyCounts()).toEqual([0, 8, 0]);
    });

    it('ignores deleted content and content without an account', async () => {
      const at = '2026-12-09T12:00:00Z';
      await client`INSERT INTO topic_posts VALUES (${randomUUID()}, ${at}, ${at})`;
      await client`INSERT INTO games VALUES (NULL, ${at})`;
      expect(await dailyCounts()).toEqual([0, 0, 0]);
    });

    it('counts likes and follows, but not account actions or undoing a like', async () => {
      const at = '2026-12-09T12:00:00Z';
      await act(randomUUID(), 'like', at);
      await act(randomUUID(), 'follow', at);
      await act(randomUUID(), 'login', at);
      await act(randomUUID(), 'unlike', at);
      expect(await dailyCounts()).toEqual([0, 2, 0]);
    });

    it('counts a member once on a day they practised and contributed', async () => {
      const a = randomUUID();
      await practise(a, '2026-12-09', 'Asia/Tokyo');
      await act(a, 'like', '2026-12-09T03:00:00Z');
      expect(await dailyCounts()).toEqual([0, 1, 0]);
    });

    it('dates and places a contribution by the latest practice day, else in UTC', async () => {
      const [practised, never] = [randomUUID(), randomUUID()];
      await practise(practised, '2026-12-02', 'Europe/Paris');
      await practise(practised, '2026-12-03', 'Asia/Tokyo');
      await act(practised, 'like', '2026-12-08T20:00:00Z');
      await act(never, 'like', '2026-12-08T20:00:00Z');

      const { series, locations } = await getActiveMembers(period, previous, database);
      expect(series.daily.map((d) => d.count)).toEqual([1, 1, 0]);
      expect(locations.countries).toEqual([{ country: 'JP', count: 1 }]);
      expect(locations.withoutCountry).toBe(1);
    });
  });

  it('leaves out contributions from before the first practice day', async () => {
    await practise(randomUUID(), '2026-12-10', 'Asia/Tokyo');
    await act(randomUUID(), 'like', '2026-12-09T12:00:00Z');
    const { series } = await getActiveMembers(period, previous, database);
    expect(series.total).toBe(1);
  });

  it('lists the same members it counts for a country, a continent and no country', async () => {
    const [jp, ke, none] = [randomUUID(), randomUUID(), randomUUID()];
    await practise(jp, '2026-12-08', 'Asia/Tokyo');
    await practise(ke, '2026-12-08', 'Africa/Nairobi');
    await practise(ke, '2026-12-07', 'Asia/Tokyo');
    await act(none, 'like', '2026-12-09T12:00:00Z');

    const { locations } = await getActiveMembers(period, previous, database);
    expect(locations.countries.map((c) => c.country)).toEqual(['JP', 'KE']);
    expect(locations.withoutCountry).toBe(1);
    const idsIn = (region: ActiveRegion) => getActiveMemberIds({ period, region }, database);
    expect(await idsIn('JP')).toEqual(new Set([jp]));
    expect(await idsIn('africa')).toEqual(new Set([ke]));
    expect(await idsIn('none')).toEqual(new Set([none]));
    expect(await idsIn('FR')).toEqual(new Set());
  });
});
