import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { gameTextHashSql, games } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  MOBILE_SHARED_GAMES_PER_PAGE,
  getMobileSharedGame,
  isMobileSharedGameShown,
  latestLikedSharedGameAt,
  listLikedMobileSharedGames,
  listMobileSharedGames,
  listMobileSharedGamesByAuthor,
  listOwnMobileSharedGames,
} from './shared-games';

// Runs only through `pnpm --filter web test:db`, against isolated tables in
// the local Supabase. The games table is copied from `public` and given the
// text-check columns when the local database does not have them yet, so the
// suite does not depend on which migrations were applied there. Opening
// detection and the translations are stubbed: this suite is about which
// games are sent.
const state = vi.hoisted(() => ({ db: undefined as unknown, blockedIds: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => `topics.openings.names.${key}`,
}));
vi.mock('@/lib/openings/detect-game-opening', () => ({
  detectGameOpening: async () => ({ slug: 'italian', name: 'Italian Game', ecoCode: 'C50' }),
}));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => state.blockedIds,
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_shared_games_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const viewer = randomUUID();
const author = randomUUID();

let sequence = 0;
/** A time-ordered id, so a later game sorts first as a UUIDv7 would. */
function nextGameId(): string {
  sequence += 1;
  return `00000000-0000-7000-8000-${sequence.toString().padStart(12, '0')}`;
}

async function profile(
  id: string,
  username: string,
  extra: { visibility?: string; banned?: boolean; deleted?: boolean } = {}
): Promise<void> {
  await client`
    INSERT INTO profiles (id, username, profile_visibility, banned_at, deleted_at)
    VALUES (${id}, ${username}, ${extra.visibility ?? 'public'},
            ${extra.banned ? new Date().toISOString() : null}, ${extra.deleted ? new Date().toISOString() : null})`;
}

/** A published game by `authorId`; its text passes the check unless `checked` is false. */
async function game(
  authorId: string | null,
  extra: {
    checked?: boolean;
    status?: string;
    deleted?: boolean;
    title?: string;
    setupPlies?: number;
  } = {}
): Promise<string> {
  const id = nextGameId();
  await client`
    INSERT INTO games (id, author_id, title, description, moves, player_color, engine_config,
                       result, engine_kind, engine_elo, move_count, status, deleted_at,
                       operation_totals, setup_plies)
    VALUES (${id}, ${authorId}, ${extra.title ?? `Game ${sequence}`}, 'Notes',
            ${JSON.stringify(['e4', 'e5'])}::jsonb, 'white', ${JSON.stringify({ kind: 'stockfish', skillLevel: 5 })}::jsonb,
            'win', 'stockfish', 1500, 2, ${extra.status ?? 'public'},
            ${extra.deleted ? new Date().toISOString() : null}, ${JSON.stringify({ peeks: 0 })}::jsonb,
            ${extra.setupPlies ?? null})`;
  if (extra.checked !== false) {
    await (state.db as ReturnType<typeof drizzle>)
      .update(games)
      .set({ contentCheckVerdict: 'passed', contentCheckHash: gameTextHashSql() })
      .where(eq(games.id, id));
  }
  return id;
}

async function report(gameId: string, status: 'open' | 'dismissed' = 'open'): Promise<void> {
  await client`
    INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash,
                                 status, resolved_at)
    VALUES (${viewer}, 'game', ${gameId}, 'spam', ${randomUUID()}, ${status},
            ${status === 'open' ? null : new Date().toISOString()})`;
}

const byAuthor = async (authorId: string, page = 1) =>
  listMobileSharedGamesByAuthor(viewer, authorId, { page, locale: 'en' });

const listedIds = async (sort: 'new' | 'clean' | 'strong' = 'new', page = 1) =>
  (await listMobileSharedGames(viewer, { sort, page, locale: 'en' })).games.map((g) => g.id);

describe('mobile shared games in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE games (LIKE public.games INCLUDING ALL)`;
    await client`
      ALTER TABLE games
        ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
        ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
        ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    await client`CREATE TABLE profiles (LIKE public.profiles INCLUDING ALL)`;
    await client`CREATE TABLE content_reports (LIKE public.content_reports INCLUDING ALL)`;
    await client`CREATE TABLE likes (LIKE public.likes INCLUDING ALL)`;
    await client`CREATE TABLE game_comments (LIKE public.game_comments INCLUDING ALL)`;
    await client`
      ALTER TABLE game_comments
        ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
        ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
        ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE games, profiles, content_reports, likes, game_comments`;
    state.blockedIds = [];
    await profile(viewer, 'viewer');
    await profile(author, 'author');
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("sends another member's checked game with its author, opening and likes", async () => {
    const id = await game(author);
    await client`INSERT INTO likes (user_id, target_type, target_id) VALUES (${viewer}, 'game', ${id})`;

    expect(await listMobileSharedGames(viewer, { sort: 'new', page: 1, locale: 'ja' })).toEqual({
      games: [
        expect.objectContaining({
          id,
          author: { userId: author, username: 'author', displayName: null, avatarUrl: null },
          openingName: 'Italian Game',
          openingEcoCode: 'C50',
          startingFen: null,
          likeCount: 1,
          liked: true,
          self: false,
          checked: true,
        }),
      ],
      page: 1,
      hasMore: false,
    });
    expect(await getMobileSharedGame(viewer, id, 'en')).toMatchObject({
      id,
      moves: ['e4', 'e5'],
      operationTotals: { peeks: 0 },
    });
  });

  it('counts the comments on each game that are live and whose current text passed the check', async () => {
    const id = await game(author);
    const quiet = await game(author);
    const comment = async (body: string, extra: { passed?: boolean; deleted?: boolean } = {}) => {
      const commentId = randomUUID();
      await client`
        INSERT INTO game_comments (id, game_id, author_id, body, deleted_at)
        VALUES (${commentId}, ${id}, ${author}, ${body},
                ${extra.deleted ? new Date().toISOString() : null})`;
      if (extra.passed !== false) {
        await client`
          UPDATE game_comments SET content_check_verdict = 'passed',
            content_check_hash = encode(sha256(convert_to(body, 'UTF8')), 'hex')
          WHERE id = ${commentId}`;
      }
      return commentId;
    };
    await comment('Counted');
    await comment('Counted too');
    await comment('Unchecked', { passed: false });
    await comment('Deleted', { deleted: true });
    const edited = await comment('Edited after the check');
    await client`UPDATE game_comments SET body = 'Edited' WHERE id = ${edited}`;

    const { games: listed } = await listMobileSharedGames(viewer, {
      sort: 'new',
      page: 1,
      locale: 'en',
    });
    expect(listed.map((g) => [g.id, g.commentCount])).toEqual([
      [quiet, 0],
      [id, 2],
    ]);
    expect((await getMobileSharedGame(viewer, id, 'en'))?.commentCount).toBe(2);
  });

  it('does not send a game whose current text the check has not passed', async () => {
    const unchecked = await game(author, { checked: false });
    const edited = await game(author);
    await client`UPDATE games SET title = 'Edited after the check' WHERE id = ${edited}`;

    expect(await listedIds()).toEqual([]);
    expect(await getMobileSharedGame(viewer, unchecked, 'en')).toBeUndefined();
    expect(await getMobileSharedGame(viewer, edited, 'en')).toBeUndefined();
  });

  it('does not send a game whose author cannot be named', async () => {
    const anonymous = await game(null);
    const privateAuthor = randomUUID();
    await profile(privateAuthor, 'private', { visibility: 'private' });
    const deletedAuthor = randomUUID();
    await profile(deletedAuthor, 'deleted', { deleted: true });
    const bannedAuthor = randomUUID();
    await profile(bannedAuthor, 'banned', { banned: true });
    const ids = [
      anonymous,
      await game(privateAuthor),
      await game(deletedAuthor),
      await game(bannedAuthor),
      await game(randomUUID()),
    ];

    expect(await listedIds()).toEqual([]);
    for (const id of ids) {
      expect(await getMobileSharedGame(viewer, id, 'en')).toBeUndefined();
      expect(await isMobileSharedGameShown(viewer, id)).toBe(false);
    }
  });

  it('does not send a game whose author is in a block relationship with the viewer', async () => {
    const id = await game(author);
    state.blockedIds = [author];

    expect(await listedIds()).toEqual([]);
    expect(await getMobileSharedGame(viewer, id, 'en')).toBeUndefined();
    expect(await isMobileSharedGameShown(viewer, id)).toBe(false);
  });

  it('does not send a game the viewer has an open report on, and does once it is resolved', async () => {
    const reported = await game(author);
    const dismissed = await game(author);
    await report(reported);
    await report(dismissed, 'dismissed');

    expect(await listedIds()).toEqual([dismissed]);
    expect(await getMobileSharedGame(viewer, reported, 'en')).toBeUndefined();
    expect(await isMobileSharedGameShown(viewer, reported)).toBe(false);
  });

  it('does not send a withdrawn or private game', async () => {
    const withdrawn = await game(author, { deleted: true });
    const privateGame = await game(author, { status: 'private' });

    expect(await listedIds()).toEqual([]);
    expect(await getMobileSharedGame(viewer, withdrawn, 'en')).toBeUndefined();
    expect(await getMobileSharedGame(viewer, privateGame, 'en')).toBeUndefined();
  });

  it("sends the viewer's own unchecked game to mine and its page, but not the list", async () => {
    const ownUnchecked = await game(viewer, { checked: false });
    const ownChecked = await game(viewer);
    await game(author);

    expect(await listedIds()).not.toContain(ownUnchecked);
    expect(await listedIds()).toContain(ownChecked);

    const mine = await listOwnMobileSharedGames(viewer, { sort: 'new', page: 1, locale: 'en' });
    expect(mine.games.map((g) => [g.id, g.self, g.checked, g.author])).toEqual([
      [ownChecked, true, true, null],
      [ownUnchecked, true, false, null],
    ]);
    expect(await getMobileSharedGame(viewer, ownUnchecked, 'en')).toMatchObject({
      self: true,
      checked: false,
      author: null,
    });
    expect(await isMobileSharedGameShown(viewer, ownUnchecked)).toBe(true);
  });

  it("puts the viewer's own games in the order asked for", async () => {
    const strong = await game(viewer);
    const weak = await game(viewer, { checked: false });
    await client`UPDATE games SET engine_elo = 2400 WHERE id = ${strong}`;
    await client`UPDATE games SET engine_elo = 800 WHERE id = ${weak}`;
    const ids = async (sort: 'new' | 'strong') =>
      (await listOwnMobileSharedGames(viewer, { sort, page: 1, locale: 'en' })).games.map(
        (g) => g.id
      );

    expect(await ids('new')).toEqual([weak, strong]);
    expect(await ids('strong')).toEqual([strong, weak]);
  });

  it('pages twenty at a time newest first, with hasMore from one extra row', async () => {
    const ids: string[] = [];
    for (let i = 0; i < MOBILE_SHARED_GAMES_PER_PAGE + 1; i += 1) ids.push(await game(author));
    const newestFirst = [...ids].reverse();

    const first = await listMobileSharedGames(viewer, { sort: 'new', page: 1, locale: 'en' });
    expect(first.games.map((g) => g.id)).toEqual(newestFirst.slice(0, 20));
    expect(first.hasMore).toBe(true);

    const second = await listMobileSharedGames(viewer, { sort: 'new', page: 2, locale: 'en' });
    expect(second).toEqual({
      games: [expect.objectContaining({ id: ids[0] })],
      page: 2,
      hasMore: false,
    });
  });

  describe('the games the viewer liked', () => {
    /** The viewer's like (or `by`'s) on `gameId`, made at minute `minute`. */
    const like = (gameId: string, minute: number, by = viewer) => client`
      INSERT INTO likes (user_id, target_type, target_id, created_at)
      VALUES (${by}, 'game', ${gameId}, ${new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()})`;
    const likedIds = async (page = 1) =>
      (await listLikedMobileSharedGames(viewer, { page, locale: 'en' })).games.map((g) => g.id);

    it("lists the viewer's likes alone, the latest like first", async () => {
      const older = await game(author);
      const newer = await game(author);
      const notLiked = await game(author);
      await like(older, 2);
      await like(newer, 1);
      await like(notLiked, 3, author);

      expect(await likedIds()).toEqual([older, newer]);
      expect(await latestLikedSharedGameAt(viewer)).toEqual(new Date(Date.UTC(2026, 0, 1, 0, 2)));
    });

    it('leaves out a liked game the viewer may not be shown', async () => {
      const unchecked = await game(author, { checked: false });
      const withdrawn = await game(author, { deleted: true });
      const reported = await game(author);
      await report(reported);
      for (const id of [unchecked, withdrawn, reported]) await like(id, 1);
      expect(await likedIds()).toEqual([]);
      expect(await latestLikedSharedGameAt(viewer)).toBeUndefined();

      const shown = await game(author);
      await like(shown, 1);
      expect(await likedIds()).toEqual([shown]);
      state.blockedIds = [author];
      expect(await likedIds()).toEqual([]);
    });

    it('pages twenty at a time', async () => {
      for (let i = 0; i <= MOBILE_SHARED_GAMES_PER_PAGE; i += 1) await like(await game(author), i);
      expect(await likedIds(1)).toHaveLength(MOBILE_SHARED_GAMES_PER_PAGE);
      expect(await likedIds(2)).toHaveLength(1);
    });
  });

  it('sends the moves set up before the game in every list and on the page', async () => {
    const id = await game(author, { setupPlies: 1 });
    const own = await game(viewer, { setupPlies: 2 });

    const shared = await listMobileSharedGames(viewer, { sort: 'new', page: 1, locale: 'en' });
    expect(shared.games.map((g) => [g.id, g.moveCount, g.setupPlies])).toEqual([
      [own, 2, 2],
      [id, 2, 1],
    ]);
    const mine = await listOwnMobileSharedGames(viewer, { sort: 'new', page: 1, locale: 'en' });
    expect(mine.games.map((g) => g.setupPlies)).toEqual([2]);
    expect((await byAuthor(author)).games.map((g) => g.setupPlies)).toEqual([1]);
    expect(await getMobileSharedGame(viewer, id, 'en')).toMatchObject({ setupPlies: 1 });
  });

  describe("a member's published games", () => {
    it("lists only that member's, newest first, twenty at a time", async () => {
      const ids: string[] = [];
      for (let i = 0; i < MOBILE_SHARED_GAMES_PER_PAGE + 1; i += 1) ids.push(await game(author));
      await game(viewer);

      const first = await byAuthor(author);
      expect(first.games.map((g) => g.id)).toEqual([...ids].reverse().slice(0, 20));
      expect(first.hasMore).toBe(true);
      expect(await byAuthor(author, 2)).toEqual({
        games: [expect.objectContaining({ id: ids[0], self: false, checked: true })],
        page: 2,
        hasMore: false,
      });
    });

    it('leaves out what the shared list leaves out: unchecked, reported, withdrawn, private', async () => {
      const shown = await game(author);
      await game(author, { checked: false });
      await report(await game(author));
      await game(author, { deleted: true });
      await game(author, { status: 'private' });

      expect((await byAuthor(author)).games.map((g) => g.id)).toEqual([shown]);
    });

    it('is empty for a member in a block relationship with the viewer', async () => {
      await game(author);
      state.blockedIds = [author];

      expect((await byAuthor(author)).games).toEqual([]);
    });

    it("has the viewer's own unchecked games on their own profile", async () => {
      const unchecked = await game(viewer, { checked: false });

      expect((await byAuthor(viewer)).games).toEqual([
        expect.objectContaining({ id: unchecked, self: true, checked: false, author: null }),
      ]);
    });
  });

  it('answers undefined for an id that is not a UUID', async () => {
    expect(await getMobileSharedGame(viewer, 'not-a-uuid', 'en')).toBeUndefined();
    expect(await isMobileSharedGameShown(viewer, 'not-a-uuid')).toBe(false);
  });
});
