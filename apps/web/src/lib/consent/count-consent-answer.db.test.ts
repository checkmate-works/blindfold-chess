import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import * as schema from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { countConsentAnswer } from './count-consent-answer';

// Never load app credentials. Only an isolated table on local Supabase is used.
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  db: undefined,
}));

const schemaName = `consent_answers_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 4,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const database = drizzle(client, { schema });

describe('countConsentAnswer', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    const migration = readdirSync('drizzle').find((name) =>
      name.endsWith('_create_consent_answer_counts.sql')
    );
    await client.unsafe(readFileSync(`drizzle/${migration}`, 'utf8'));
  });

  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('adds up each answer per UTC day, including ones that arrive together', async () => {
    const lateOnThe4th = new Date('2026-12-04T23:59:59Z');
    const earlyOnThe5th = new Date('2026-12-05T00:00:00Z');

    await Promise.all([
      countConsentAnswer('granted', lateOnThe4th, database),
      countConsentAnswer('granted', lateOnThe4th, database),
      countConsentAnswer('granted', lateOnThe4th, database),
      countConsentAnswer('denied', lateOnThe4th, database),
      countConsentAnswer('granted', earlyOnThe5th, database),
    ]);

    const rows = await database
      .select()
      .from(schema.consentAnswerCounts)
      .orderBy(schema.consentAnswerCounts.day, schema.consentAnswerCounts.decision);
    expect(rows).toEqual([
      { day: '2026-12-04', decision: 'denied', answers: 1 },
      { day: '2026-12-04', decision: 'granted', answers: 3 },
      { day: '2026-12-05', decision: 'granted', answers: 1 },
    ]);
  });
});
