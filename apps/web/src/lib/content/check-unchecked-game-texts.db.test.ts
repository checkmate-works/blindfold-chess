import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { gameTextPassedSql, games } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { checkUncheckedGameTexts } from './check-unchecked-game-texts';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose `games` copies the real table (columns,
// defaults and CHECK constraints): the run's queue then holds only the rows
// this file writes, and the shared `public.games` is never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const check = vi.mocked(checkText);

const schemaName = `game_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

async function insertGame(
  title: string,
  description: string | null,
  createdAt: string,
  authorId: string | null = randomUUID()
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO games (id, author_id, title, description, moves, player_color, engine_config,
                       result, engine_kind, engine_elo, move_count, created_at)
    VALUES (${id}, ${authorId}, ${title}, ${description}, '[]'::jsonb, 'white',
            '{}'::jsonb, 'win', 'stockfish', 1500, 0, ${createdAt})
  `;
  return id;
}

async function readGame(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, title, status, deleted_at,
           encode(sha256(convert_to(title || E'\\n' || coalesce(description, ''), 'UTF8')), 'hex')
             AS current_hash
    FROM games WHERE id = ${id}
  `;
  return row!;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: gameTextPassedSql() })
    .from(games)
    .where(eq(games.id, id));
  return row!.passed;
}

describe('published game text check cron in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE games (LIKE public.games INCLUDING ALL)`;
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE games`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('takes public games with an author oldest first, and records the hash of the title and description it judged', async () => {
    const newer = await insertGame('newer game', null, '2030-01-01T00:00:02Z');
    const older = await insertGame('older game', '日本語の説明', '2030-01-01T00:00:01Z');
    const anonymous = await insertGame('no account', null, '2030-01-01T00:00:00Z', null);
    const deleted = await insertGame('deleted game', null, '2030-01-01T00:00:00Z');
    await client`UPDATE games SET deleted_at = now() WHERE id = ${deleted}`;
    const unlisted = await insertGame('private game', null, '2030-01-01T00:00:00Z');
    await client`UPDATE games SET status = 'private' WHERE id = ${unlisted}`;
    check.mockImplementation(async (text) =>
      text === 'newer game\n'
        ? { verdict: 'flagged', categories: ['INSULTS'] }
        : { verdict: 'passed' }
    );

    expect(await checkUncheckedGameTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual([
      'older game\n日本語の説明',
      'newer game\n',
    ]);
    const olderRow = await readGame(older);
    expect(olderRow.content_check_verdict).toBe('passed');
    expect(olderRow.content_check_hash).toBe(olderRow.current_hash);
    const newerRow = await readGame(newer);
    expect(newerRow).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
      status: 'public',
      deleted_at: null,
    });
    expect(await client`SELECT kind, target_id FROM admin_notifications`).toEqual([
      { kind: 'game_text_flagged', target_id: null },
    ]);
    for (const id of [anonymous, deleted, unlisted]) {
      expect((await readGame(id)).content_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('stores the categories a game was flagged for, and clears them when its edited text passes', async () => {
    const id = await insertGame('a game', 'rude', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedGameTexts();
    expect((await readGame(id)).content_check_categories).toEqual(['INSULTS', 'HATE']);

    await client`UPDATE games SET description = 'polite' WHERE id = ${id}`;
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedGameTexts();
    expect(await readGame(id)).toMatchObject({
      content_check_verdict: 'passed',
      content_check_categories: null,
    });
  });

  it('puts a game whose description was edited back in the queue, and its earlier pass no longer counts', async () => {
    const id = await insertGame('a game', 'first description', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedGameTexts();
    expect(await passed(id)).toBe(true);

    await client`UPDATE games SET description = 'edited description' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);

    check.mockClear();
    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(check).toHaveBeenCalledWith('a game\nedited description');
    expect(await passed(id)).toBe(true);
  });

  it('writes nothing to a game whose title changed while it was being judged', async () => {
    const id = await insertGame('before', null, '2030-01-01T00:00:00Z');
    check.mockImplementation(async () => {
      await client`UPDATE games SET title = 'after' WHERE id = ${id}`;
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 1, passed: 0 });
    const row = await readGame(id);
    expect(row.content_check_hash).toBeNull();
    expect(row.content_check_verdict).toBeNull();
  });

  it('marks a game the check failed on and keeps it out of the queue during the retry back-off', async () => {
    const id = await insertGame('rejected every time', null, '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect((await readGame(id)).content_check_failed_at).not.toBeNull();

    check.mockClear();
    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });
});
