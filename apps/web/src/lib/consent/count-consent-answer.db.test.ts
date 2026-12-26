import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import * as schema from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { countConsentBannerEvent } from './count-consent-answer';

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

describe('countConsentBannerEvent', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    const migrations = readdirSync('drizzle')
      .filter(
        (name) =>
          name.endsWith('_create_consent_answer_counts.sql') ||
          name.endsWith('_count_consent_views_by_regime.sql')
      )
      .sort();
    for (const migration of migrations) {
      await client.unsafe(readFileSync(`drizzle/${migration}`, 'utf8'));
    }
  });

  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('adds up each event per UTC day and regime, including ones that arrive together', async () => {
    const lateOnThe4th = new Date('2026-12-04T23:59:59Z');
    const earlyOnThe5th = new Date('2026-12-05T00:00:00Z');
    const count = (regime: 'opt_in' | 'opt_out', event: 'granted' | 'denied' | 'shown', at: Date) =>
      countConsentBannerEvent({ regime, event }, at, database);

    await Promise.all([
      count('opt_in', 'shown', lateOnThe4th),
      count('opt_in', 'shown', lateOnThe4th),
      count('opt_in', 'granted', lateOnThe4th),
      count('opt_in', 'granted', lateOnThe4th),
      count('opt_in', 'granted', lateOnThe4th),
      count('opt_in', 'denied', lateOnThe4th),
      count('opt_out', 'shown', lateOnThe4th),
      count('opt_out', 'denied', lateOnThe4th),
      count('opt_in', 'granted', earlyOnThe5th),
      count('opt_out', 'shown', earlyOnThe5th),
    ]);

    const answers = schema.consentAnswerCounts;
    expect(
      await database.select().from(answers).orderBy(answers.day, answers.regime, answers.decision)
    ).toEqual([
      { day: '2026-12-04', regime: 'opt_in', decision: 'denied', answers: 1 },
      { day: '2026-12-04', regime: 'opt_in', decision: 'granted', answers: 3 },
      { day: '2026-12-04', regime: 'opt_out', decision: 'denied', answers: 1 },
      { day: '2026-12-05', regime: 'opt_in', decision: 'granted', answers: 1 },
    ]);
    const views = schema.consentBannerViews;
    expect(await database.select().from(views).orderBy(views.day, views.regime)).toEqual([
      { day: '2026-12-04', regime: 'opt_in', views: 2 },
      { day: '2026-12-04', regime: 'opt_out', views: 1 },
      { day: '2026-12-05', regime: 'opt_out', views: 1 },
    ]);
  });
});
