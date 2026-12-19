import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { TEXT_CHECK_DAILY_BUDGET_UNITS, reserveTextCheckUnits } from './text-check-budget';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose `text_check_usage` copies the real table: the
// shared `public.text_check_usage` (today's row included) is never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
// Notices are covered by the unit test; here they find no mail settings, so
// they warn (to these doubles) and write the time to the day's notice column,
// marking that notice handled for the day.
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const schemaName = `text_check_budget_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const DAY_ONE = new Date('2030-01-01T23:59:59.000Z');
const DAY_TWO = new Date('2030-01-02T00:00:00.000Z');

async function unitsOn(day: string): Promise<number | undefined> {
  const [row] = await client`SELECT units FROM text_check_usage WHERE day = ${day}`;
  return row?.units;
}

describe('text check budget in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE text_check_usage (LIKE public.text_check_usage INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    vi.stubEnv('MODERATION_NOTIFY_EMAIL', '');
    vi.stubEnv('CONTACT_TO_EMAIL', '');
    vi.stubEnv('CONTACT_FROM_EMAIL', '');
    vi.stubEnv('RESEND_API_KEY', '');
    await client`TRUNCATE text_check_usage`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('reserves up to the limit exactly, and refuses the reservation that would cross it without counting it', async () => {
    await expect(reserveTextCheckUnits(TEXT_CHECK_DAILY_BUDGET_UNITS - 3, DAY_ONE)).resolves.toBe(
      true
    );
    await expect(reserveTextCheckUnits(3, DAY_ONE)).resolves.toBe(true);
    expect(await unitsOn('2030-01-01')).toBe(TEXT_CHECK_DAILY_BUDGET_UNITS);

    await expect(reserveTextCheckUnits(1, DAY_ONE)).resolves.toBe(false);
    expect(await unitsOn('2030-01-01')).toBe(TEXT_CHECK_DAILY_BUDGET_UNITS);
  });

  it('refuses a reservation larger than what is left even while smaller ones still fit', async () => {
    await reserveTextCheckUnits(TEXT_CHECK_DAILY_BUDGET_UNITS - 2, DAY_ONE);
    await expect(reserveTextCheckUnits(3, DAY_ONE)).resolves.toBe(false);
    expect(await unitsOn('2030-01-01')).toBe(TEXT_CHECK_DAILY_BUDGET_UNITS - 2);
    await expect(reserveTextCheckUnits(2, DAY_ONE)).resolves.toBe(true);
  });

  it('never lets overlapping reservations together cross the limit', async () => {
    await reserveTextCheckUnits(TEXT_CHECK_DAILY_BUDGET_UNITS - 5, DAY_ONE);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => reserveTextCheckUnits(1, DAY_ONE))
    );
    expect(results.filter(Boolean)).toHaveLength(5);
    expect(await unitsOn('2030-01-01')).toBe(TEXT_CHECK_DAILY_BUDGET_UNITS);
  });

  it('starts counting again from zero in a new row when the UTC day changes', async () => {
    await reserveTextCheckUnits(TEXT_CHECK_DAILY_BUDGET_UNITS, DAY_ONE);
    await expect(reserveTextCheckUnits(1, DAY_ONE)).resolves.toBe(false);

    await expect(reserveTextCheckUnits(7, DAY_TWO)).resolves.toBe(true);
    expect(await unitsOn('2030-01-02')).toBe(7);
    expect(await unitsOn('2030-01-01')).toBe(TEXT_CHECK_DAILY_BUDGET_UNITS);
  });
});
