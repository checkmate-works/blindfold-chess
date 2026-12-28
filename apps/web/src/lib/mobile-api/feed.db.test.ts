import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  articleTextHashSql,
  articles,
  chunkTextHashSql,
  chunks,
  gameTextHashSql,
  games,
  topicPostContentHashSql,
  topicPosts,
} from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  MOBILE_FEED_PER_PAGE,
  listMobileFeed,
  readLikeableFeedItem,
  setMobileFeedItemLike,
} from './feed';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase. The tables are given the text-check
// columns when the local database does not have them yet, so the suite does
// not depend on which migrations were applied there. The opening list, the
// opening detection and the attachments have suites of their own and are
// canned; a notification is recorded instead of written.
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  blockedIds: [] as string[],
  blocksUnreadable: false,
  notified: [] as unknown[],
}));
vi.mock('server-only', () => ({}));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('@/lib/openings/master-queries', () => ({
  getOpenings: async () => [
    { slug: 'sicilian', name: 'Sicilian Defense', fen: 'the opening position' },
  ],
}));
vi.mock('@/lib/openings/detect-game-opening', () => ({ detectGameOpening: async () => null }));
vi.mock('./post-attachments', () => ({ loadMobilePostAttachments: async () => new Map() }));
vi.mock('@/lib/security/rate-limit', () => ({}));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => {
    if (state.blocksUnreadable) throw new Error('blocks unreadable');
    return state.blockedIds;
  },
  assertNotBlocked: async () => null,
}));
vi.mock('@/lib/users/activity-log', () => ({ logActivityEvent: () => undefined }));
vi.mock('@/lib/notifications/notification', () => ({
  createNotification: (event: unknown) => state.notified.push(event),
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  ...(await vi.importActual('@/lib/db/profile-select')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_feed_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const CHECKED_TABLES = ['topic_posts', 'games', 'game_comments', 'chunks', 'articles', 'positions'];
const TABLES = [
  ...CHECKED_TABLES,
  'feed_items',
  'profiles',
  'content_reports',
  'likes',
  'topic_post_ratings',
  'puzzle_solutions',
  'user_blocks',
  'featured_puzzles',
  'featured_memory_positions',
  'challenge_results',
];

const viewer = randomUUID();
const author = randomUUID();
const FEN = '8/8/8/8/8/8/8/R3R3 w - - 0 1';
const database = () => state.db as ReturnType<typeof drizzle>;

async function profile(
  id: string,
  username: string,
  extra: { visibility?: string; banned?: boolean; deleted?: boolean } = {}
): Promise<string> {
  const now = new Date().toISOString();
  await client`
    INSERT INTO profiles (id, username, profile_visibility, banned_at, deleted_at)
    VALUES (${id}, ${username}, ${extra.visibility ?? 'public'},
            ${extra.banned ? now : null}, ${extra.deleted ? now : null})`;
  return id;
}

let sequence = 0;
/** Each call a minute after the last, so later fixtures are newer items. */
const nextTime = () => new Date(Date.UTC(2026, 0, 1, 0, (sequence += 1))).toISOString();

/** Inserts the feed row itself and answers its id. */
async function feedItem(
  entityType: string,
  entityId: string,
  actorId: string,
  metadata: unknown = {},
  createdAt = nextTime()
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO feed_items (id, entity_type, entity_id, actor_id, metadata, created_at)
    VALUES (${id}, ${entityType}, ${entityId}, ${actorId}, ${JSON.stringify(metadata)}::jsonb,
            ${createdAt})`;
  return id;
}

type Verdict = 'passed' | 'flagged' | null;
type Content = { itemId: string; entityId: string };

/**
 * What a member wrote and its feed item, one factory per kind whose text is
 * checked. `verdict` is the check's, `null` when it has not run yet.
 */
const WRITTEN = {
  topicPost: async (authorId: string, verdict: Verdict = 'passed'): Promise<Content> => {
    const id = randomUUID();
    await client`
      INSERT INTO topic_posts (id, user_id, topic_type, topic_key, content)
      VALUES (${id}, ${authorId}, 'square', 'e4', 'A thought')`;
    await database()
      .update(topicPosts)
      .set({ contentCheckVerdict: verdict, contentCheckHash: topicPostContentHashSql() })
      .where(eq(topicPosts.id, id));
    return { entityId: id, itemId: await feedItem('topic_post', id, authorId) };
  },
  sharedGame: async (authorId: string, verdict: Verdict = 'passed'): Promise<Content> => {
    const id = randomUUID();
    await client`
      INSERT INTO games (id, author_id, title, moves, player_color, engine_config, result,
                         engine_kind, engine_elo, move_count, status)
      VALUES (${id}, ${authorId}, 'A game', ${JSON.stringify(['e4'])}::jsonb, 'white',
              ${JSON.stringify({ kind: 'stockfish', skillLevel: 5 })}::jsonb, 'win', 'stockfish',
              1500, 1, 'public')`;
    await database()
      .update(games)
      .set({ contentCheckVerdict: verdict, contentCheckHash: gameTextHashSql() })
      .where(eq(games.id, id));
    return { entityId: id, itemId: await feedItem('game', id, authorId, { result: 'win' }) };
  },
  chunk: async (authorId: string, verdict: Verdict = 'passed'): Promise<Content> => {
    const id = randomUUID();
    await client`
      INSERT INTO chunks (id, user_id, title, slug, representative_fen, status)
      VALUES (${id}, ${authorId}, 'A chunk', ${`chunk-${id}`}, ${FEN}, 'draft')`;
    await database()
      .update(chunks)
      .set({ contentCheckVerdict: verdict, contentCheckHash: chunkTextHashSql() })
      .where(eq(chunks.id, id));
    return { entityId: id, itemId: await feedItem('chunk', id, authorId, { kind: 'created' }) };
  },
  article: async (authorId: string, verdict: Verdict = 'passed'): Promise<Content> => {
    const id = randomUUID();
    await client`
      INSERT INTO articles (id, slug, title, content, content_json, content_format, locale, status,
                            published_at, author_id, origin)
      VALUES (${id}, ${`a${id.slice(0, 8)}`}, 'An article', 'Body',
              ${JSON.stringify({ type: 'doc', content: [] })}::jsonb, 'tiptap_json', 'en',
              'published', ${nextTime()}, ${authorId}, 'member')`;
    await database()
      .update(articles)
      .set({ contentCheckVerdict: verdict, contentCheckHash: articleTextHashSql() })
      .where(eq(articles.id, id));
    return { entityId: id, itemId: await feedItem('article', id, authorId) };
  },
};
const WRITTEN_KINDS = Object.keys(WRITTEN) as (keyof typeof WRITTEN)[];
const REPORT_TARGET = {
  topicPost: 'topic_post',
  sharedGame: 'game',
  chunk: 'chunk',
  article: 'article',
} as const;
const TABLE_OF = {
  topicPost: 'topic_posts',
  sharedGame: 'games',
  chunk: 'chunks',
  article: 'articles',
} as const;

async function problem(
  authorId: string,
  extra: { type?: 'puzzle' | 'memory'; featured?: boolean; deleted?: boolean } = {}
): Promise<Content> {
  const id = randomUUID();
  const type = extra.type ?? 'puzzle';
  await client`
    INSERT INTO positions (id, user_id, type, fen, title, deleted_at)
    VALUES (${id}, ${authorId}, ${type}, ${FEN}, 'A problem',
            ${extra.deleted ? new Date().toISOString() : null})`;
  if (extra.featured !== false) {
    const table = type === 'puzzle' ? 'featured_puzzles' : 'featured_memory_positions';
    await client`INSERT INTO ${client(table)} (position_id) VALUES (${id})`;
  }
  return { entityId: id, itemId: await feedItem('position', id, authorId, { type }) };
}

const RANK = { menuType: 'square_colors', leaderboardKey: 'white', rank: 3, score: 40 };

async function rankUpdate(
  actorId: string,
  metadata: Record<string, unknown> = {},
  extra: { removed?: boolean } = {}
): Promise<string> {
  const resultId = randomUUID();
  await client`
    INSERT INTO challenge_results (id, user_id, menu_type, leaderboard_key, score, time_taken,
                                   deleted_at)
    VALUES (${resultId}, ${actorId}, 'square_colors', 'white', 40, 60,
            ${extra.removed ? new Date().toISOString() : null})`;
  return feedItem('challenge_rank_update', resultId, actorId, { ...RANK, ...metadata });
}

const joined = (memberId: string, createdAt?: string) =>
  feedItem('member_joined', memberId, memberId, {}, createdAt);

async function report(
  targetType: string,
  targetId: string,
  status: 'open' | 'dismissed' = 'open'
): Promise<void> {
  await client`
    INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash,
                                 status, resolved_at)
    VALUES (${viewer}, ${targetType}, ${targetId}, 'spam', ${randomUUID()}, ${status},
            ${status === 'open' ? null : new Date().toISOString()})`;
}

const read = (page = 1) => listMobileFeed(viewer, { page, locale: 'en' });
const shownIds = async (page = 1) => (await read(page)).items.map((item) => item.id);

describe('the mobile home timeline in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    for (const table of CHECKED_TABLES) {
      await client`
        ALTER TABLE ${client(table)}
          ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
          ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
          ADD COLUMN IF NOT EXISTS content_check_categories text[],
          ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    }
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE ${client(TABLES)}`;
    state.blockedIds = [];
    state.blocksUnreadable = false;
    state.notified = [];
    await profile(viewer, 'viewer');
    await profile(author, 'author');
  });
  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('sends all seven kinds, newest first, each with its own content and its actor', async () => {
    const post = await WRITTEN.topicPost(author);
    const game = await WRITTEN.sharedGame(author);
    const chunk = await WRITTEN.chunk(author);
    const publishedId = await feedItem('chunk', chunk.entityId, author, { kind: 'published' });
    const puzzle = await problem(author);
    const memory = await problem(author, { type: 'memory' });
    const article = await WRITTEN.article(author);
    const rankId = await rankUpdate(author, { previousRank: 7 });
    const joinedId = await joined(author);

    const { items, page, hasMore } = await read();

    expect({ page, hasMore }).toEqual({ page: 1, hasMore: false });
    const actor = { userId: author, username: 'author', displayName: null, avatarUrl: null };
    expect(items).toMatchObject([
      { id: joinedId, kind: 'memberJoined', liked: false, likeCount: 0 },
      {
        id: rankId,
        kind: 'rankUpdate',
        module: 'square_colors',
        leaderboardKey: 'white',
        rank: 3,
        previousRank: 7,
        liked: false,
        likeCount: 0,
      },
      { id: article.itemId, kind: 'article', article: { title: 'An article', checked: true } },
      {
        id: memory.itemId,
        kind: 'problem',
        problemType: 'memoryPosition',
        problem: { id: memory.entityId, title: 'A problem', fen: FEN },
      },
      {
        id: puzzle.itemId,
        kind: 'problem',
        problemType: 'puzzle',
        problem: { id: puzzle.entityId, title: 'A problem', fen: FEN },
      },
      { id: publishedId, kind: 'chunk', event: 'published', chunk: { id: chunk.entityId } },
      { id: chunk.itemId, kind: 'chunk', event: 'created', chunk: { id: chunk.entityId } },
      { id: game.itemId, kind: 'sharedGame', game: { id: game.entityId, checked: true } },
      { id: post.itemId, kind: 'topicPost', post: { id: post.entityId, body: 'A thought' } },
    ]);
    for (const item of items) expect(item).toMatchObject({ actor, self: false });
  });

  it('sends the board of each content: the final position and how it was played, the opening', async () => {
    const square = await WRITTEN.topicPost(author);
    const opening = await WRITTEN.topicPost(author);
    await client`
      UPDATE topic_posts SET topic_type = 'opening', topic_key = 'sicilian'
      WHERE id = ${opening.entityId}`;
    const game = await WRITTEN.sharedGame(author);
    const broken = await WRITTEN.sharedGame(author);
    await client`
      UPDATE games SET moves = ${JSON.stringify(['e4', 'e4'])}::jsonb WHERE id = ${broken.entityId}`;

    await client`
      UPDATE games SET play_settings = ${JSON.stringify({ boardVisibility: 'never' })}::jsonb
      WHERE id = ${game.entityId}`;

    const { items } = await read();

    expect(items.map((item) => item.id)).toEqual([
      broken.itemId,
      game.itemId,
      opening.itemId,
      square.itemId,
    ]);
    const [brokenItem, gameItem, openingItem, squareItem] = items;
    expect(gameItem).toMatchObject({
      game: {
        finalFen: expect.stringMatching(/^rnbqkbnr\/pppppppp\/8\/8\/4P3\//),
        playSettings: { boardVisibility: 'never' },
      },
    });
    expect(brokenItem).not.toHaveProperty('game.finalFen');
    expect(brokenItem).not.toHaveProperty('game.playSettings');
    expect(openingItem).toMatchObject({ post: { openingFen: 'the opening position' } });
    expect(squareItem).not.toHaveProperty('post.openingFen');
  });

  it('counts the checked, live comments of a chunk and of a problem, replies included', async () => {
    const chunk = await WRITTEN.chunk(author);
    const slug = `chunk-${chunk.entityId}`;
    const puzzle = await problem(author);
    const memory = await problem(author, { type: 'memory' });
    const comment = async (topicType: string, topicKey: string, verdict: Verdict = 'passed') => {
      const { entityId, itemId } = await WRITTEN.topicPost(author, verdict);
      await client`DELETE FROM feed_items WHERE id = ${itemId}`;
      await client`
        UPDATE topic_posts SET topic_type = ${topicType}, topic_key = ${topicKey}
        WHERE id = ${entityId}`;
      return entityId;
    };
    const parent = await comment('chunk', slug);
    const reply = await comment('chunk', slug);
    await client`
      UPDATE topic_posts SET parent_id = ${parent}, root_post_id = ${parent} WHERE id = ${reply}`;
    await comment('chunk', slug, null);
    const deleted = await comment('chunk', slug);
    await client`UPDATE topic_posts SET deleted_at = now() WHERE id = ${deleted}`;
    await comment('position_puzzle', puzzle.entityId);
    // Another kind's topic of the same key is another thread.
    await comment('position_puzzle', memory.entityId);

    expect((await read()).items).toMatchObject([
      { id: memory.itemId, problem: { commentCount: 0 } },
      { id: puzzle.itemId, problem: { commentCount: 1 } },
      { id: chunk.itemId, chunk: { commentCount: 2 } },
    ]);
  });

  it('is an empty last page when nothing was ever posted', async () => {
    expect(await read()).toEqual({ items: [], page: 1, hasMore: false });
  });

  it('does not lose or repeat rows of the same instant across pages', async () => {
    // The rows differ by microseconds at most, which a JS Date cannot tell apart.
    const ids = await Promise.all(
      Array.from({ length: MOBILE_FEED_PER_PAGE + 5 }, (_, i) =>
        joined(author, `2026-01-01T00:00:00.00000${i % 3}Z`)
      )
    );

    const first = await read(1);
    const second = await read(2);

    expect(first.items).toHaveLength(MOBILE_FEED_PER_PAGE);
    expect(first.hasMore).toBe(true);
    expect(second.items).toHaveLength(5);
    expect(second.hasMore).toBe(false);
    const read25 = [...first.items, ...second.items].map((item) => item.id);
    expect(read25.toSorted()).toEqual(ids.toSorted());
    expect(await shownIds(1)).toEqual(first.items.map((item) => item.id));
  });

  it('fills a page with 20 items however many hidden ones lie between them', async () => {
    for (let i = 0; i < MOBILE_FEED_PER_PAGE; i += 1) {
      await joined(author);
      await WRITTEN.topicPost(author, null);
      await feedItem('topic_post', randomUUID(), author);
    }

    const { items, hasMore } = await read();

    expect(items).toHaveLength(MOBILE_FEED_PER_PAGE);
    expect(hasMore).toBe(false);
  });

  describe.each(WRITTEN_KINDS)("another member's item of kind %s", (kind) => {
    it.each([null, 'flagged'] as const)('is hidden while the verdict is %s', async (verdict) => {
      await WRITTEN[kind](author, verdict);
      expect(await shownIds()).toEqual([]);
    });

    it('is hidden while the viewer has an open report on it, and back once dismissed', async () => {
      const reported = await WRITTEN[kind](author);
      const dismissed = await WRITTEN[kind](author);
      await report(REPORT_TARGET[kind], reported.entityId);
      await report(REPORT_TARGET[kind], dismissed.entityId, 'dismissed');

      expect(await shownIds()).toEqual([dismissed.itemId]);
    });

    it('is hidden when either side blocked the other', async () => {
      await WRITTEN[kind](author);
      expect(await shownIds()).toHaveLength(1);
      state.blockedIds = [author];
      expect(await shownIds()).toEqual([]);
    });

    it('is hidden once it is taken down or gone', async () => {
      const removed = await WRITTEN[kind](author);
      const gone = await WRITTEN[kind](author);
      const table = client(TABLE_OF[kind]);
      if (kind === 'article') {
        await client`UPDATE articles SET status = 'removed' WHERE id = ${removed.entityId}`;
      } else {
        await client`UPDATE ${table} SET deleted_at = now() WHERE id = ${removed.entityId}`;
      }
      await client`DELETE FROM ${table} WHERE id = ${gone.entityId}`;

      expect(await shownIds()).toEqual([]);
    });
  });

  it('hides every kind by a member who is private, deleted or suspended', async () => {
    for (const extra of [{ visibility: 'private' }, { deleted: true }, { banned: true }]) {
      const member = await profile(randomUUID(), `m${(sequence += 1)}`, extra);
      for (const kind of WRITTEN_KINDS) await WRITTEN[kind](member);
      await problem(member);
      await rankUpdate(member);
      await joined(member);
    }
    await joined(randomUUID());

    expect(await shownIds()).toEqual([]);
  });

  it('hides the problems, rank updates and arrivals of a blocked member', async () => {
    await problem(author);
    await rankUpdate(author);
    await joined(author);
    expect(await shownIds()).toHaveLength(3);
    state.blockedIds = [author];
    expect(await shownIds()).toEqual([]);
  });

  it("sends another member's problem only when featured, and the viewer's own either way", async () => {
    const featured = await problem(author);
    await problem(author, { featured: false });
    await problem(author, { type: 'memory', featured: false });
    await problem(author, { deleted: true });
    const own = await problem(viewer, { featured: false });

    expect(await shownIds()).toEqual([own.itemId, featured.itemId]);
  });

  it("sends the viewer's own post, chunk and article before the check, their game only after it", async () => {
    const post = await WRITTEN.topicPost(viewer, null);
    await WRITTEN.sharedGame(viewer, null);
    const checkedGame = await WRITTEN.sharedGame(viewer);
    const chunk = await WRITTEN.chunk(viewer, 'flagged');
    const article = await WRITTEN.article(viewer, null);

    const { items } = await read();

    expect(items).toMatchObject([
      { id: article.itemId, article: { self: true, checked: false } },
      { id: chunk.itemId, chunk: { self: true, checked: false } },
      { id: checkedGame.itemId, game: { self: true, checked: true } },
      { id: post.itemId, post: { self: true, checked: false } },
    ]);
    for (const item of items) {
      expect(item).toMatchObject({ self: true, actor: { userId: viewer, username: 'viewer' } });
    }
  });

  it("sends a private viewer's own items, without an actor", async () => {
    await client`UPDATE profiles SET profile_visibility = 'private' WHERE id = ${viewer}`;
    await WRITTEN.topicPost(viewer);
    await joined(viewer);

    expect((await read()).items).toMatchObject([
      { kind: 'memberJoined', self: true, actor: null },
      { kind: 'topicPost', self: true, actor: null },
    ]);
  });

  it('sends a rank update only for a live result, in the top ten, on a known board', async () => {
    const tenth = await rankUpdate(author, { rank: 10 });
    await rankUpdate(author, { rank: 11 });
    await rankUpdate(author, { rank: '3' });
    await rankUpdate(author, { rank: null });
    await rankUpdate(author, { menuType: 'retired_module' });
    await rankUpdate(author, { leaderboardKey: undefined });
    await rankUpdate(author, {}, { removed: true });
    await feedItem('challenge_rank_update', randomUUID(), author, RANK);

    expect(await shownIds()).toEqual([tenth]);
  });

  it('keeps the past rank updates of a member who has since hidden from the leaderboards', async () => {
    const id = await rankUpdate(author);
    await client`UPDATE profiles SET hidden_from_leaderboard = true WHERE id = ${author}`;

    expect(await shownIds()).toEqual([id]);
  });

  it('hides a kind it does not know, a reply and a post of another kind of topic', async () => {
    await feedItem('streak', randomUUID(), author);
    const reply = await WRITTEN.topicPost(author);
    const root = await WRITTEN.topicPost(author);
    await client`
      UPDATE topic_posts SET parent_id = ${root.entityId}, root_post_id = ${root.entityId}
      WHERE id = ${reply.entityId}`;
    const elsewhere = await WRITTEN.topicPost(author);
    await client`UPDATE topic_posts SET topic_type = 'article' WHERE id = ${elsewhere.entityId}`;

    expect(await shownIds()).toEqual([root.itemId]);
  });

  it('fails rather than answer when the blocks cannot be read', async () => {
    await joined(author);
    state.blocksUnreadable = true;

    await expect(read()).rejects.toThrow('blocks unreadable');
  });

  describe('likes', () => {
    const setLike = async (id: string, liked: boolean) => {
      const item = await readLikeableFeedItem(viewer, id);
      if (!item) throw new Error('not likeable');
      return setMobileFeedItemLike(viewer, item, liked);
    };

    it('keeps one like however often it is asked for, and shows it on the item', async () => {
      const id = await joined(author);
      await client`
        INSERT INTO likes (user_id, target_type, target_id)
        VALUES (${author}, 'member_joined', ${id})`;

      expect(await setLike(id, true)).toEqual({ liked: true, likeCount: 2 });
      expect(await setLike(id, true)).toEqual({ liked: true, likeCount: 2 });
      expect((await read()).items).toMatchObject([{ id, liked: true, likeCount: 2 }]);

      expect(await setLike(id, false)).toEqual({ liked: false, likeCount: 1 });
      expect(await setLike(id, false)).toEqual({ liked: false, likeCount: 1 });
      expect((await read()).items).toMatchObject([{ id, liked: false, likeCount: 1 }]);
      expect(state.notified).toHaveLength(1);
    });

    it('notifies the owner with what the web sends: the board for a rank, nothing for an arrival', async () => {
      const rankId = await rankUpdate(author);
      const joinedId = await joined(author);
      await setLike(rankId, true);
      await setLike(joinedId, true);

      const event = { userId: author, actorId: viewer, type: 'like' };
      expect(state.notified).toEqual([
        {
          ...event,
          targetType: 'challenge_rank_update',
          targetId: rankId,
          metadata: { menuType: 'square_colors', leaderboardKey: 'white' },
        },
        { ...event, targetType: 'member_joined', targetId: joinedId, metadata: {} },
      ]);
    });

    it("sets a problem's own like, and notifies its author as the web does", async () => {
      const { entityId, itemId } = await problem(author);

      expect(await setLike(itemId, true)).toEqual({ liked: true, likeCount: 1 });
      expect(await setLike(itemId, true)).toEqual({ liked: true, likeCount: 1 });
      expect((await read()).items).toMatchObject([{ problem: { liked: true, likeCount: 1 } }]);
      expect(await client`SELECT target_type, target_id FROM likes`).toEqual([
        { target_type: 'position', target_id: entityId },
      ]);
      expect(state.notified).toMatchObject([
        { userId: author, targetId: entityId, metadata: { positionType: 'puzzle' } },
      ]);

      expect(await setLike(itemId, false)).toEqual({ liked: false, likeCount: 0 });
    });

    it('writes nothing for an item deleted since it was read', async () => {
      const id = await joined(author);
      const item = await readLikeableFeedItem(viewer, id);
      await client`DELETE FROM feed_items WHERE id = ${id}`;

      expect(await setMobileFeedItemLike(viewer, item!, true)).toEqual({ error: 'notFound' });
      expect(await client`SELECT 1 FROM likes`).toHaveLength(0);
    });

    it('takes no like on a hidden item, another kind, a missing one or an id that is none', async () => {
      const removed = await rankUpdate(author, {}, { removed: true });
      const banned = await profile(randomUUID(), 'banned', { banned: true });
      const hidden = await joined(banned);
      const post = await WRITTEN.topicPost(author);
      const unfeatured = await problem(author, { featured: false });
      const blocked = await joined(author);
      const ids = [removed, hidden, post.itemId, unfeatured.itemId, randomUUID(), 'not-a-uuid'];

      for (const id of ids) expect(await readLikeableFeedItem(viewer, id)).toBeNull();
      expect(await readLikeableFeedItem(viewer, blocked)).not.toBeNull();
      state.blockedIds = [author];
      expect(await readLikeableFeedItem(viewer, blocked)).toBeNull();
    });
  });
});
