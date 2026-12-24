import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import * as schema from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import type { ActiveRegion } from '../active-region';
import {
  getActiveMemberEngagement,
  getActiveMemberIds,
  getActiveMembers as queryActiveMembers,
} from './active-members';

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
const earn = (userId: string, amount: number, at: string) =>
  client`INSERT INTO exp_events (user_id, amount, created_at) VALUES (${userId}, ${amount}, ${at})`;

const period = { startDate: '2026-12-08', endDate: '2026-12-10' };
const previous = { startDate: '2026-12-05', endDate: '2026-12-07' };

/** `signups` stands in for the Supabase Auth user list, which is not in this database. */
const getActiveMembers = (signups: { id: string; created_at: string }[] = []) =>
  queryActiveMembers(period, previous, database, async () => signups);

describe('active members', () => {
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
        CREATE TABLE exp_events (user_id uuid, amount int, created_at timestamptz);
        CREATE TABLE profiles (id uuid, username varchar);
      `);
    });
  });

  beforeEach(async () => {
    await client`TRUNCATE user_activity_days, topic_posts, positions, chunks, games, repertoires,
      repertoire_lines, game_comments, chunk_edit_requests, position_edit_requests,
      user_activity_log, exp_events, profiles`;
  });

  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('is empty when nobody has practised', async () => {
    const { series, locations, recordsSince } = await getActiveMembers();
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

    const { series, locations, recordsSince } = await getActiveMembers();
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
    const dailyCounts = async () => (await getActiveMembers()).series.daily.map((d) => d.count);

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

      const { series, locations } = await getActiveMembers();
      expect(series.daily.map((d) => d.count)).toEqual([1, 1, 0]);
      expect(locations.countries).toEqual([{ country: 'JP', count: 1 }]);
      expect(locations.withoutCountry).toBe(1);
    });
  });

  it('leaves out contributions from before the first practice day', async () => {
    await practise(randomUUID(), '2026-12-10', 'Asia/Tokyo');
    await act(randomUUID(), 'like', '2026-12-09T12:00:00Z');
    const { series } = await getActiveMembers();
    expect(series.total).toBe(1);
  });

  it('lists the same members it counts for a country, a continent and no country', async () => {
    const [jp, ke, none] = [randomUUID(), randomUUID(), randomUUID()];
    await practise(jp, '2026-12-08', 'Asia/Tokyo');
    await practise(ke, '2026-12-08', 'Africa/Nairobi');
    await practise(ke, '2026-12-07', 'Asia/Tokyo');
    await act(none, 'like', '2026-12-09T12:00:00Z');

    const { locations } = await getActiveMembers();
    expect(locations.countries.map((c) => c.country)).toEqual(['JP', 'KE']);
    expect(locations.withoutCountry).toBe(1);
    const idsIn = (region: ActiveRegion) => getActiveMemberIds({ period, region }, database);
    expect(await idsIn('JP')).toEqual(new Set([jp]));
    expect(await idsIn('africa')).toEqual(new Set([ke]));
    expect(await idsIn('none')).toEqual(new Set([none]));
    expect(await idsIn('FR')).toEqual(new Set());
  });

  it('lists members with and without a country for all regions', async () => {
    const [jp, none] = [randomUUID(), randomUUID()];
    await practise(jp, '2026-12-08', 'Asia/Tokyo');
    await act(none, 'like', '2026-12-09T12:00:00Z');
    expect(await getActiveMemberIds({ period, region: 'all' }, database)).toEqual(
      new Set([jp, none])
    );
  });

  describe('engagement', () => {
    it('is empty when nobody has practised', async () => {
      const { engagement } = await getActiveMembers();
      expect(engagement.stickiness).toBeNull();
      expect(engagement.frequency.map((f) => f.total)).toEqual([0, 0, 0, 0]);
      expect(engagement.lifecycle).toBeNull();
      expect(engagement.topMembers).toEqual([]);
    });

    it('tells new, retained, returned and churned members apart, by sign-up in UTC', async () => {
      const [signedUp, stayed, cameBack, left] = Array.from({ length: 4 }, () => randomUUID());
      await practise(randomUUID(), '2026-12-01', 'Asia/Tokyo');
      await practise(signedUp, '2026-12-08', 'Asia/Tokyo');
      await practise(stayed, '2026-12-06', 'Asia/Tokyo');
      await practise(stayed, '2026-12-08', 'Asia/Tokyo');
      await practise(cameBack, '2026-12-10', 'Asia/Tokyo');
      await practise(left, '2026-12-07', 'Asia/Tokyo');

      const { series, engagement } = await getActiveMembers([
        { id: signedUp, created_at: '2026-12-08T00:00:00Z' },
        { id: stayed, created_at: '2026-12-07T23:59:59Z' },
        { id: cameBack, created_at: '2026-01-01T00:00:00Z' },
      ]);
      expect(engagement.lifecycle).toEqual({ new: 1, retained: 1, returned: 1, churned: 1 });
      expect(series.total).toBe(3);
      expect(engagement.frequency[0]).toEqual({ bucket: 'd1', total: 3, previousTotal: 2 });
    });

    it('does not compare with a previous period from before the first practice day', async () => {
      await practise(randomUUID(), '2026-12-06', 'Asia/Tokyo');
      await practise(randomUUID(), '2026-12-08', 'Asia/Tokyo');
      const { engagement } = await getActiveMembers();
      expect(engagement.lifecycle).toBeNull();
      expect(engagement.frequency.map((f) => f.previousTotal)).toEqual([0, 0, 0, 0]);
      expect(engagement.frequency[0].total).toBe(1);
    });

    it('names the 10 members with the most active days', async () => {
      const [most, nameless] = [randomUUID(), randomUUID()];
      for (const date of ['2026-12-08', '2026-12-09', '2026-12-10']) {
        await practise(most, date, 'Asia/Tokyo');
      }
      await practise(nameless, '2026-12-08', 'Asia/Tokyo');
      await practise(nameless, '2026-12-09', 'Asia/Tokyo');
      for (let i = 0; i < 10; i++) await practise(randomUUID(), '2026-12-08', 'Asia/Tokyo');
      await client`INSERT INTO profiles VALUES (${most}, 'most')`;
      await earn(most, 30, '2026-12-09T12:00:00Z');

      const { topMembers } = (await getActiveMembers()).engagement;
      expect(topMembers).toHaveLength(10);
      expect(topMembers[0]).toEqual({
        userId: most,
        username: 'most',
        activeDays: 3,
        practiceDays: 3,
        contributionDays: 0,
        lastActiveDate: '2026-12-10',
        expEarned: 30,
      });
      expect(topMembers[1]).toMatchObject({ userId: nameless, username: null, expEarned: 0 });
    });
  });

  describe('getActiveMemberEngagement', () => {
    const engagementIn = (region: ActiveRegion) =>
      getActiveMemberEngagement({ period, region }, database);

    it('has exactly the members of getActiveMemberIds for every kind of region', async () => {
      const [jp, ke, none] = [randomUUID(), randomUUID(), randomUUID()];
      await practise(jp, '2026-12-08', 'Asia/Tokyo');
      await practise(ke, '2026-12-08', 'Africa/Nairobi');
      await act(none, 'like', '2026-12-09T12:00:00Z');
      for (const [region, size] of [
        ['JP', 1],
        ['africa', 1],
        ['none', 1],
        ['all', 3],
        ['FR', 0],
      ] as const) {
        const ids = new Set((await engagementIn(region)).keys());
        expect(ids).toEqual(await getActiveMemberIds({ period, region }, database));
        expect(ids.size).toBe(size);
      }
    });

    it('counts a day with a practice and likes once as active, once as each kind', async () => {
      const a = randomUUID();
      await practise(a, '2026-12-09', 'Asia/Tokyo');
      await act(a, 'like', '2026-12-09T03:00:00Z');
      await act(a, 'follow', '2026-12-09T04:00:00Z');
      expect((await engagementIn('JP')).get(a)).toMatchObject({
        activeDays: 1,
        practiceDays: 1,
        contributionDays: 1,
      });
    });

    it('nets cancelled Exp and leaves out Exp from outside the period', async () => {
      const [a, b] = [randomUUID(), randomUUID()];
      await practise(a, '2026-12-08', 'Asia/Tokyo');
      await practise(b, '2026-12-08', 'Asia/Tokyo');
      await earn(a, 50, '2026-12-08T00:00:00Z');
      await earn(a, 20, '2026-12-10T23:59:59Z');
      await earn(a, -20, '2026-12-10T23:59:59Z');
      await earn(a, 100, '2026-12-07T23:59:59Z');
      await earn(a, 100, '2026-12-11T00:00:00Z');

      const engagement = await engagementIn('all');
      expect(engagement.get(a)?.expEarned).toBe(50);
      expect(engagement.get(b)?.expEarned).toBe(0);
    });
  });
});
