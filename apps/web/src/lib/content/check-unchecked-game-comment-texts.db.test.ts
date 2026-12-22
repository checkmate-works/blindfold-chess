import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { gameCommentTextPassedSql, gameComments } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  checkGameCommentTextNow,
  checkUncheckedGameCommentTexts,
} from './check-unchecked-game-comment-texts';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose `games` and `game_comments` copy the real
// tables (columns, defaults and CHECK constraints; `LIKE` copies no foreign
// key): the run's queue then holds only the rows this file writes, and the
// shared tables are never touched.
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

const schemaName = `game_comment_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const WRITTEN_AT = '2030-01-01T00:00:00Z';

async function insertGame(): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO games (id, author_id, title, description, moves, player_color, engine_config,
                       result, engine_kind, engine_elo, move_count)
    VALUES (${id}, ${randomUUID()}, 'a game', null, '[]'::jsonb, 'white',
            '{}'::jsonb, 'win', 'stockfish', 1500, 0)
  `;
  return id;
}

async function insertComment(gameId: string, body: string, createdAt: string): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO game_comments (id, game_id, author_id, body, created_at, updated_at)
    VALUES (${id}, ${gameId}, ${randomUUID()}, ${body}, ${createdAt}, ${WRITTEN_AT})
  `;
  return id;
}

async function readComment(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, deleted_at,
           updated_at = ${WRITTEN_AT}::timestamptz AS updated_at_unmoved,
           encode(sha256(convert_to(body, 'UTF8')), 'hex') AS current_hash
    FROM game_comments WHERE id = ${id}
  `;
  return row!;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: gameCommentTextPassedSql() })
    .from(gameComments)
    .where(eq(gameComments.id, id));
  return row!.passed;
}

describe('game comment text check in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE games (LIKE public.games INCLUDING ALL)`;
    await client`CREATE TABLE game_comments (LIKE public.game_comments INCLUDING ALL)`;
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE games, game_comments, admin_notifications`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('takes live comments on public games oldest first, records the hash of the body it judged, and leaves updated_at alone', async () => {
    const game = await insertGame();
    const newer = await insertComment(game, 'newer comment', '2030-01-01T00:00:02Z');
    const older = await insertComment(game, '日本語のコメント', '2030-01-01T00:00:01Z');
    const deleted = await insertComment(game, 'deleted comment', '2030-01-01T00:00:00Z');
    await client`UPDATE game_comments SET deleted_at = now() WHERE id = ${deleted}`;
    const privateGame = await insertGame();
    await client`UPDATE games SET status = 'private' WHERE id = ${privateGame}`;
    const onPrivate = await insertComment(privateGame, 'hidden', '2030-01-01T00:00:00Z');
    const deletedGame = await insertGame();
    await client`UPDATE games SET deleted_at = now() WHERE id = ${deletedGame}`;
    const onDeleted = await insertComment(deletedGame, 'gone', '2030-01-01T00:00:00Z');
    check.mockImplementation(async (text) =>
      text === 'newer comment'
        ? { verdict: 'flagged', categories: ['INSULTS'] }
        : { verdict: 'passed' }
    );

    expect(await checkUncheckedGameCommentTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual(['日本語のコメント', 'newer comment']);
    const olderRow = await readComment(older);
    expect(olderRow.content_check_verdict).toBe('passed');
    expect(olderRow.content_check_hash).toBe(olderRow.current_hash);
    expect(olderRow.updated_at_unmoved).toBe(true);
    expect(await readComment(newer)).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
      deleted_at: null,
      updated_at_unmoved: true,
    });
    expect(await client`SELECT kind, target_id FROM admin_notifications`).toEqual([
      { kind: 'game_comment_text_flagged', target_id: null },
    ]);
    for (const id of [deleted, onPrivate, onDeleted]) {
      expect((await readComment(id)).content_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('stores the categories a comment was flagged for, and clears them when its edited body passes', async () => {
    const id = await insertComment(await insertGame(), 'rude', WRITTEN_AT);
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedGameCommentTexts();
    expect((await readComment(id)).content_check_categories).toEqual(['INSULTS', 'HATE']);

    await client`UPDATE game_comments SET body = 'polite' WHERE id = ${id}`;
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedGameCommentTexts();
    expect(await readComment(id)).toMatchObject({
      content_check_verdict: 'passed',
      content_check_categories: null,
    });
  });

  it('puts an edited comment back in the queue, and its earlier pass no longer counts', async () => {
    const id = await insertComment(await insertGame(), 'first body', WRITTEN_AT);
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedGameCommentTexts();
    expect(await passed(id)).toBe(true);

    await client`UPDATE game_comments SET body = 'edited body' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);

    check.mockClear();
    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(check).toHaveBeenCalledWith('edited body');
    expect(await passed(id)).toBe(true);
  });

  it('judges one comment right after it is written, leaving the others to the cron', async () => {
    const game = await insertGame();
    const other = await insertComment(game, 'written earlier', '2030-01-01T00:00:00Z');
    const id = await insertComment(game, 'just written', '2030-01-01T00:00:01Z');
    check.mockResolvedValue({ verdict: 'passed' });

    await checkGameCommentTextNow(id);

    expect(check.mock.calls).toEqual([['just written']]);
    expect(await passed(id)).toBe(true);
    expect((await readComment(id)).updated_at_unmoved).toBe(true);
    expect((await readComment(other)).content_check_verdict).toBeNull();
  });

  it('marks a comment the check failed on, without moving updated_at, and keeps it out of the queue during the retry back-off', async () => {
    const id = await insertComment(await insertGame(), 'rejected every time', WRITTEN_AT);
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readComment(id);
    expect(row.content_check_failed_at).not.toBeNull();
    expect(row.updated_at_unmoved).toBe(true);

    check.mockClear();
    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });
});
