import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  MOBILE_TOPIC_POSTS_PER_PAGE,
  getMobileOpenings,
  getMobileTopicPost,
  isMobileTopicPostShown,
  latestLikedTopicPostAt,
  listLikedMobileTopicPosts,
  listMobileTopicPosts,
  listMobileTopicPostsByAuthor,
  listRecentMobileTopicPosts,
  resolveMobilePostTopic,
} from './topic-posts';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase. What of an attachment is sent is the
// attachment suite's subject and the opening list the master's; here they
// are canned.
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  blockedIds: [] as string[],
  limited: false,
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) =>
    key === 'sicilian-defense' ? 'シシリアン' : `topics.openings.names.${key}`,
}));
vi.mock('@/lib/openings/master-queries', () => ({
  getOpenings: async () => [
    {
      slug: 'sicilian-defense',
      name: 'Sicilian Defense',
      ecoCode: 'B20',
      pgn: '1. e4 c5',
      fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2',
      firstMoveSquare: 'e4',
      parentSlug: null,
    },
    {
      slug: 'english-opening',
      name: 'English Opening',
      ecoCode: 'A10',
      pgn: '1. c4',
      fen: 'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq c3 0 1',
      firstMoveSquare: 'c4',
      parentSlug: null,
    },
  ],
}));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => state.blockedIds,
}));
vi.mock('@/lib/security/rate-limit', () => ({
  createOpeningPostRateLimit: (slug: string) => ({ action: `create_opening_post:${slug}` }),
  isRateLimited: async () => state.limited,
}));
vi.mock('./post-attachments', () => ({
  loadMobilePostAttachments: async (ids: string[]) =>
    new Map(ids.map((id) => [id, { hasOther: true }])),
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_topic_posts_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const TABLES = [
  'topic_posts',
  'topic_post_ratings',
  'profiles',
  'likes',
  'content_reports',
  'user_follows',
];
const me = randomUUID();
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
const E4 = { kind: 'squares', topicType: 'square', topicKey: 'e4' } as const;
const SICILIAN = { kind: 'openings', topicType: 'opening', topicKey: 'sicilian-defense' } as const;
const PAGE = { page: 1, locale: 'ja' };

async function member(
  name: string,
  extra: { visibility?: string; banned?: boolean } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO profiles (id, username, display_name, profile_visibility, banned_at)
    VALUES (${id}, ${name}, ${name.toUpperCase()}, ${extra.visibility ?? 'public'},
            ${extra.banned ? at(0) : null})`;
  return id;
}

/** A post (or, with `root`, a reply) whose text passed the check unless `passed` is false. */
async function post(
  authorId: string,
  extra: {
    topic?: { topicType: string; topicKey: string };
    root?: string;
    passed?: boolean;
    deleted?: boolean;
    minute?: number;
    text?: string;
    replyPermission?: string;
  } = {}
): Promise<string> {
  const id = randomUUID();
  const topic = extra.topic ?? E4;
  const text = extra.text ?? 'Text';
  const created = at(extra.minute ?? 0);
  await client`
    INSERT INTO topic_posts (id, user_id, topic_type, topic_key, parent_id, root_post_id, content,
                             reply_permission, created_at, updated_at, deleted_at,
                             content_check_verdict, content_check_hash)
    VALUES (${id}, ${authorId}, ${topic.topicType}, ${topic.topicKey}, ${extra.root ?? null},
            ${extra.root ?? null}, ${text}, ${extra.replyPermission ?? 'everyone'}, ${created},
            ${created}, ${extra.deleted ? at(0) : null},
            ${extra.passed === false ? null : 'passed'},
            encode(sha256(convert_to(${text}, 'UTF8')), 'hex'))`;
  return id;
}

const like = (postId: string, minute: number, by: string = me) => client`
  INSERT INTO likes (user_id, target_type, target_id, created_at)
  VALUES (${by}, 'topic_post', ${postId}, ${at(minute)})`;

const ids = (page: { posts: { id: string }[] }) => page.posts.map((p) => p.id);

describe('topic posts in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    await client`
      ALTER TABLE topic_posts
        ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
        ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
        ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE ${client(TABLES)}`;
    state.blockedIds = [];
    state.limited = false;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('sends a post with its author, counts, rating and topic, and nothing else of the row', async () => {
    const bob = await member('bob');
    const id = await post(bob, { topic: SICILIAN, text: 'Sharp', replyPermission: 'followers' });
    await client`
      INSERT INTO topic_post_ratings (post_id, preference_rating, proficiency_rating)
      VALUES (${id}, 5, null)`;
    await post(bob, { topic: SICILIAN, root: id });
    await post(bob, { topic: SICILIAN, root: id, passed: false });
    await post(bob, { topic: SICILIAN, root: id, deleted: true });
    await like(id, 1);
    await like(id, 2, bob);

    const { posts, hasMore, canPost } = await listMobileTopicPosts(me, SICILIAN, {
      ...PAGE,
      sort: 'new',
    });

    expect(hasMore).toBe(false);
    expect(canPost).toBe(true);
    expect(posts).toEqual([
      {
        id,
        topicKind: 'openings',
        topicKey: 'sicilian-defense',
        topicName: 'シシリアン',
        body: 'Sharp',
        createdAt: at(0),
        edited: false,
        author: { userId: bob, username: 'bob', displayName: 'BOB', avatarUrl: null },
        self: false,
        likeCount: 2,
        liked: true,
        checked: true,
        replyCount: 1,
        replyPermission: 'followers',
        rating: { preference: 5, proficiency: null },
        attachments: { hasOther: true },
      },
    ]);
  });

  it("leaves out another member's post until its text passed, and sends the viewer's own at once", async () => {
    const bob = await member('bob');
    await post(bob, { passed: false });
    const mine = await post(me, { passed: false, minute: 1 });

    const page = await listMobileTopicPosts(me, E4, { ...PAGE, sort: 'new' });

    expect(page.posts).toEqual([
      expect.objectContaining({ id: mine, self: true, author: null, checked: false }),
    ]);
  });

  it('leaves out a post whose author cannot be named, is blocked, or that the viewer reported', async () => {
    const shown = await post(await member('bob'), { minute: 9 });
    await post(await member('priv', { visibility: 'private' }));
    await post(await member('banned', { banned: true }));
    await post(randomUUID());
    const carol = await member('carol');
    await post(carol);
    state.blockedIds = [carol];
    const reported = await post(await member('dave'));
    await client`
      INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash,
                                   status)
      VALUES (${me}, 'topic_post', ${reported}, 'spam', ${randomUUID()}, 'open')`;
    await post(await member('erin'), { deleted: true });

    expect(ids(await listRecentMobileTopicPosts(me, PAGE))).toEqual([shown]);
    expect(await isMobileTopicPostShown(me, E4, reported)).toBe(false);
    expect(await isMobileTopicPostShown(me, E4, shown)).toBe(true);
  });

  it('lists only top-level posts under squares and openings, newest first', async () => {
    const bob = await member('bob');
    const square = await post(bob, { minute: 1 });
    const opening = await post(bob, { topic: SICILIAN, minute: 2 });
    await post(bob, { root: square, minute: 3 });
    await post(bob, { topic: { topicType: 'announcement', topicKey: 'news' }, minute: 4 });
    await post(bob, { topic: { topicType: 'chunk', topicKey: 'x' }, minute: 5 });

    const recent = await listRecentMobileTopicPosts(me, PAGE);

    expect(ids(recent)).toEqual([opening, square]);
    expect(recent.posts.map((p) => p.topicName)).toEqual(['シシリアン', null]);
    expect(recent.posts[1].rating).toBeUndefined();
  });

  it("keeps a topic's list to that topic and orders it as asked", async () => {
    const bob = await member('bob');
    const old = await post(bob, { minute: 1 });
    const liked = await post(bob, { minute: 2 });
    const fresh = await post(bob, { minute: 3 });
    await post(bob, { topic: { topicType: 'square', topicKey: 'd4' }, minute: 4 });
    await like(liked, 5);
    await post(bob, { root: old, minute: 6 });

    const sorted = async (sort: 'new' | 'popular' | 'active') =>
      ids(await listMobileTopicPosts(me, E4, { ...PAGE, sort }));

    expect(await sorted('new')).toEqual([fresh, liked, old]);
    expect(await sorted('popular')).toEqual([liked, fresh, old]);
    expect(await sorted('active')).toEqual([old, fresh, liked]);
  });

  it('pages by the shown posts, so a page is full while there are more', async () => {
    const bob = await member('bob');
    const hidden = await member('hidden', { banned: true });
    for (let minute = 0; minute < MOBILE_TOPIC_POSTS_PER_PAGE + 1; minute += 1) {
      await post(bob, { minute: minute * 2 });
      await post(hidden, { minute: minute * 2 + 1 });
    }

    const first = await listRecentMobileTopicPosts(me, PAGE);
    const second = await listRecentMobileTopicPosts(me, { ...PAGE, page: 2 });

    expect(first.posts).toHaveLength(MOBILE_TOPIC_POSTS_PER_PAGE);
    expect(first.hasMore).toBe(true);
    expect(second.posts).toHaveLength(1);
    expect(second.hasMore).toBe(false);
  });

  it("says when an opening's post limit is spent", async () => {
    state.limited = true;

    expect((await listMobileTopicPosts(me, SICILIAN, { ...PAGE, sort: 'new' })).canPost).toBe(
      false
    );
    expect((await listMobileTopicPosts(me, E4, { ...PAGE, sort: 'new' })).canPost).toBe(true);
  });

  it("lists a member's posts, the viewer's own unchecked ones only to themselves", async () => {
    const bob = await member('bob');
    const checked = await post(bob, { minute: 1 });
    await post(bob, { passed: false, minute: 2 });
    const mine = await post(me, { passed: false });

    expect(ids(await listMobileTopicPostsByAuthor(me, bob, PAGE))).toEqual([checked]);
    expect(ids(await listMobileTopicPostsByAuthor(me, me, PAGE))).toEqual([mine]);
    expect(ids(await listMobileTopicPostsByAuthor(bob, me, PAGE))).toEqual([]);
  });

  it('lists the posts the viewer liked, the latest like first, while they are shown', async () => {
    const bob = await member('bob');
    const first = await post(bob);
    const second = await post(bob);
    const gone = await post(bob, { deleted: true });
    const reply = await post(bob, { root: first });
    expect(await latestLikedTopicPostAt(me)).toBeUndefined();
    await like(second, 1);
    await like(first, 2);
    await like(gone, 3);
    await like(reply, 4);
    await like(await post(bob), 5, bob);

    expect(ids(await listLikedMobileTopicPosts(me, PAGE))).toEqual([first, second]);
    expect((await latestLikedTopicPostAt(me))?.toISOString()).toBe(at(2));
  });

  it('opens one post of its own topic, and says whether the viewer may reply', async () => {
    const bob = await member('bob');
    const open = await post(bob);
    const closed = await post(bob, { replyPermission: 'nobody' });
    const followersOnly = await post(bob, { replyPermission: 'followers' });
    const reply = await post(bob, { root: open });

    const detail = await getMobileTopicPost(me, E4, open, 'ja');
    expect(detail).toEqual({ post: expect.objectContaining({ id: open }), canReply: true });
    expect((await getMobileTopicPost(me, E4, closed, 'ja'))?.canReply).toBe(false);
    expect((await getMobileTopicPost(bob, E4, closed, 'ja'))?.canReply).toBe(true);
    expect((await getMobileTopicPost(me, E4, followersOnly, 'ja'))?.canReply).toBe(false);
    await client`INSERT INTO user_follows (follower_id, following_id) VALUES (${me}, ${bob})`;
    expect((await getMobileTopicPost(me, E4, followersOnly, 'ja'))?.canReply).toBe(true);

    expect(await getMobileTopicPost(me, SICILIAN, open, 'ja')).toBeUndefined();
    expect(await getMobileTopicPost(me, E4, reply, 'ja')).toBeUndefined();
    expect(await getMobileTopicPost(me, E4, 'not-a-uuid', 'ja')).toBeUndefined();
  });
});

describe('the topics the app has', () => {
  it('resolves a square of the board and an opening of the list, and nothing else', async () => {
    expect(await resolveMobilePostTopic('squares', 'e4')).toEqual({
      kind: 'squares',
      topicType: 'square',
      topicKey: 'e4',
    });
    expect(await resolveMobilePostTopic('openings', 'sicilian-defense')).toEqual({
      kind: 'openings',
      topicType: 'opening',
      topicKey: 'sicilian-defense',
    });
    expect(await resolveMobilePostTopic('squares', 'i9')).toBeNull();
    expect(await resolveMobilePostTopic('openings', 'no-such-opening')).toBeNull();
    expect(await resolveMobilePostTopic('openings', 'Bad Slug')).toBeNull();
    expect(await resolveMobilePostTopic('chunks', 'e4')).toBeNull();
  });

  it("names each opening in the reader's language where it is translated, with its category", async () => {
    expect(
      (await getMobileOpenings('ja')).map(({ slug, name, category, firstMoveSquare }) => ({
        slug,
        name,
        category,
        firstMoveSquare,
      }))
    ).toEqual([
      {
        slug: 'sicilian-defense',
        name: 'シシリアン',
        category: 'semi-open',
        firstMoveSquare: 'e4',
      },
      {
        slug: 'english-opening',
        name: 'English Opening',
        category: 'flank',
        firstMoveSquare: 'c4',
      },
    ]);
  });
});
