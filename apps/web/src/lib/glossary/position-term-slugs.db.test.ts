import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { listTermSlugsOfPosition } from './position-term-slugs';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the two tables in the local Supabase.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `position_term_slugs_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 2,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const tagged = randomUUID();
const untagged = randomUUID();
const terms = { fork: randomUUID(), pin: randomUUID(), skewer: randomUUID() };

const sorted = async (slugs: Promise<string[]>) => (await slugs).sort();

describe('listTermSlugsOfPosition in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of ['glossary_terms', 'position_themes']) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING DEFAULTS)`;
    }
    state.db = drizzle(client);
    for (const [slug, id] of Object.entries(terms)) {
      await client`
        INSERT INTO glossary_terms (id, slug, term_en, category)
        VALUES (${id}, ${slug}, ${slug}, 'tactics')`;
    }
    for (const termId of [terms.fork, terms.pin]) {
      await client`INSERT INTO position_themes (position_id, term_id) VALUES (${tagged}, ${termId})`;
    }
  });
  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('names the terms a problem is linked to', async () => {
    expect(await sorted(listTermSlugsOfPosition({ positionId: tagged }))).toEqual(['fork', 'pin']);
    expect(await listTermSlugsOfPosition({ positionId: untagged })).toEqual([]);
  });

  it('adds the terms about to be linked, each once', async () => {
    const slugs = listTermSlugsOfPosition({
      positionId: tagged,
      themeIds: [terms.pin, terms.skewer],
    });
    expect(await sorted(slugs)).toEqual(['fork', 'pin', 'skewer']);
  });

  it('answers for a problem that does not exist yet from the new tags alone', async () => {
    expect(await listTermSlugsOfPosition({ themeIds: [terms.skewer] })).toEqual(['skewer']);
    expect(await listTermSlugsOfPosition({})).toEqual([]);
  });
});
