import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { isMobileGameCommentShown, loadMobileGameComments } from './game-comments';

// Runs only through `pnpm --filter web test:db`, against isolated tables in
// the local Supabase. The tables are copied from `public` and given the
// text-check columns when the local database does not have them yet, so the
// suite does not depend on which migrations were applied there.
const state = vi.hoisted(() => ({ db: undefined as unknown, blockedIds: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn() }));
vi.mock('@/lib/openings/detect-game-opening', () => ({ detectGameOpening: vi.fn() }));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => state.blockedIds,
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_game_comments_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const viewer = randomUUID();
const author = randomUUID();
const passedHash = (expression: string) =>
  client.unsafe(`encode(sha256(convert_to(${expression}, 'UTF8')), 'hex')`);

async function profile(id: string, username: string, extra: { banned?: boolean } = {}) {
  await client`
    INSERT INTO profiles (id, username, profile_visibility, banned_at)
    VALUES (${id}, ${username}, 'public', ${extra.banned ? new Date().toISOString() : null})`;
}

/** A public game by `authorId` whose title and description passed the check. */
async function game(authorId: string): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO games (id, author_id, title, description, moves, player_color, engine_config,
                       result, engine_kind, engine_elo, move_count, status)
    VALUES (${id}, ${authorId}, 'A game', 'Notes', ${JSON.stringify(['e4'])}::jsonb, 'white',
            ${JSON.stringify({ kind: 'stockfish', skillLevel: 5 })}::jsonb, 'win', 'stockfish',
            1500, 1, 'public')`;
  await client`
    UPDATE games SET content_check_verdict = 'passed',
      content_check_hash = ${passedHash(`title || E'\\n' || coalesce(description, '')`)}
    WHERE id = ${id}`;
  return id;
}

let minute = 0;
/** A comment, one minute after the previous; its body passes the check unless `checked` is false. */
async function comment(
  gameId: string,
  authorId: string,
  extra: { parentId?: string; checked?: boolean; deleted?: boolean } = {}
): Promise<string> {
  const id = randomUUID();
  minute += 1;
  const at = new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString();
  await client`
    INSERT INTO game_comments (id, game_id, parent_id, ply, author_id, body, deleted_at,
                               created_at, updated_at)
    VALUES (${id}, ${gameId}, ${extra.parentId ?? null}, 2, ${authorId}, ${`Comment ${minute}`},
            ${extra.deleted ? at : null}, ${at}, ${at})`;
  if (extra.checked !== false) {
    await client`
      UPDATE game_comments SET content_check_verdict = 'passed',
        content_check_hash = ${passedHash('body')}
      WHERE id = ${id}`;
  }
  return id;
}

describe('mobile game comments in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of ['games', 'game_comments', 'profiles', 'content_reports', 'likes']) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    for (const table of ['games', 'game_comments']) {
      await client`
        ALTER TABLE ${client(table)}
          ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
          ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
          ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    }
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE games, game_comments, profiles, content_reports, likes`;
    state.blockedIds = [];
    await profile(viewer, 'viewer');
    await profile(author, 'author');
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('sends only the comments each rule lets through, threaded, with their likes', async () => {
    const blocked = randomUUID();
    const banned = randomUUID();
    await profile(blocked, 'blocked');
    await profile(banned, 'banned', { banned: true });
    state.blockedIds = [blocked];
    const id = await game(author);

    const top = await comment(id, author);
    const ownUnchecked = await comment(id, viewer, { parentId: top, checked: false });
    await comment(id, author, { checked: false });
    await comment(id, blocked);
    await comment(id, banned);
    const reported = await comment(id, author);
    await client`
      INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash, status)
      VALUES (${viewer}, 'game_comment', ${reported}, 'spam', ${randomUUID()}, 'open')`;
    await comment(id, author, { parentId: reported });
    const deleted = await comment(id, author, { deleted: true });
    await comment(id, author, { parentId: deleted });
    await client`INSERT INTO likes (user_id, target_type, target_id) VALUES (${author}, 'game_comment', ${top})`;

    const result = await loadMobileGameComments(viewer, id);

    expect(result?.comments.map((c) => [c.id, c.threadId, c.self, c.checked, c.likeCount])).toEqual(
      [
        [top, null, false, true, 1],
        [ownUnchecked, top, true, false, 0],
      ]
    );
    expect(await isMobileGameCommentShown(viewer, id, top)).toBe(true);
    expect(await isMobileGameCommentShown(viewer, id, reported)).toBe(false);
  });

  it('lets the viewer reply only to a comment their list sends them', async () => {
    const blocked = randomUUID();
    await profile(blocked, 'blocked');
    state.blockedIds = [blocked];
    const id = await game(author);
    const otherGame = await game(author);

    const shown = await comment(id, author);
    const ownUnchecked = await comment(id, viewer, { checked: false });
    const byBlocked = await comment(id, blocked);
    const othersUnchecked = await comment(id, author, { checked: false });
    const deleted = await comment(id, author, { deleted: true });
    const onOtherGame = await comment(otherGame, author);

    expect(await isMobileGameCommentShown(viewer, id, shown)).toBe(true);
    expect(await isMobileGameCommentShown(viewer, id, ownUnchecked)).toBe(true);
    expect(await isMobileGameCommentShown(viewer, id, byBlocked)).toBe(false);
    expect(await isMobileGameCommentShown(viewer, id, othersUnchecked)).toBe(false);
    expect(await isMobileGameCommentShown(viewer, id, deleted)).toBe(false);
    expect(await isMobileGameCommentShown(viewer, id, onOtherGame)).toBe(false);
  });

  it('answers undefined when the game itself may not be shown to the viewer', async () => {
    const id = await game(author);
    await comment(id, author);
    state.blockedIds = [author];

    expect(await loadMobileGameComments(viewer, id)).toBeUndefined();
  });
});
