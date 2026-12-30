import { drizzle } from 'drizzle-orm/postgres-js';
import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  getMobileUnreadNotificationCount,
  listMobileNotifications,
  markMobileNotificationsRead,
} from './notifications';

// Runs only through `pnpm --filter web test:db`, against isolated tables in
// the local Supabase. The announcement titles normally come from a cached
// read; here the cache is a pass-through over the same tables.
const state = vi.hoisted(() => ({ db: undefined as unknown, blockedIds: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => state.blockedIds,
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_notifications_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const userId = randomUUID();
const otherUser = randomUUID();

async function announcement(
  slug: string,
  locale: string,
  title: string,
  extra: { visibility?: string; status?: string } = {}
): Promise<string> {
  const [row] = await client`
    INSERT INTO announcements (slug, title, content, locale, status, visibility, published_at)
    VALUES (${slug}, ${title}, 'Body', ${locale}, ${extra.status ?? 'published'},
            ${extra.visibility ?? 'public'}, now())
    RETURNING id`;
  return row.id as string;
}

async function notify(
  targetId: string,
  opts: { user?: string; type?: string; read?: boolean; at?: string } = {}
): Promise<void> {
  await client`
    INSERT INTO notifications (user_id, type, target_type, target_id, is_read, created_at)
    VALUES (${opts.user ?? userId}, ${opts.type ?? 'announcement'}, 'announcement', ${targetId},
            ${opts.read ?? false}, ${opts.at ?? '2026-12-01T00:00:00Z'})`;
}

describe('mobile notifications in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE announcements (LIKE public.announcements INCLUDING ALL)`;
    await client`CREATE TABLE notifications (LIKE public.notifications INCLUDING ALL)`;
    await client`CREATE TABLE profiles (LIKE public.profiles INCLUDING ALL)`;
    // The list reads a game comment's game and move, so the table must exist
    // even when no game kind is asked for.
    await client`CREATE TABLE game_comments (LIKE public.game_comments INCLUDING ALL)`;
    await client`CREATE TABLE games (LIKE public.games INCLUDING ALL)`;
    await client`CREATE TABLE content_reports (LIKE public.content_reports INCLUDING ALL)`;
    // The list reads the thread of a post's notification and the chunk a row
    // is about, so these tables must exist too whatever kind is asked for.
    await client`CREATE TABLE topic_posts (LIKE public.topic_posts INCLUDING ALL)`;
    await client`CREATE TABLE chunks (LIKE public.chunks INCLUDING ALL)`;
    await client`CREATE TABLE chunk_edit_requests (LIKE public.chunk_edit_requests INCLUDING ALL)`;
    // The list reads the title of the problem a comment is under.
    await client`CREATE TABLE positions (LIKE public.positions INCLUDING ALL)`;
    // The list reads the problem a tag suggestion is for.
    await client`CREATE TABLE position_edit_requests (LIKE public.position_edit_requests INCLUDING ALL)`;
    await client`CREATE TABLE puzzle_solutions (LIKE public.puzzle_solutions INCLUDING ALL)`;
    await client`CREATE TABLE user_blocks (LIKE public.user_blocks INCLUDING ALL)`;
    await client`CREATE TABLE featured_puzzles (LIKE public.featured_puzzles INCLUDING ALL)`;
    await client`CREATE TABLE featured_memory_positions (LIKE public.featured_memory_positions INCLUDING ALL)`;
    for (const table of [
      'games',
      'game_comments',
      'topic_posts',
      'chunks',
      'chunk_edit_requests',
      'positions',
      'position_edit_requests',
    ]) {
      await client`
        ALTER TABLE ${client(table)}
          ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
          ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
          ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    }
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE announcements, notifications, profiles, games, game_comments, content_reports, topic_posts, chunks, chunk_edit_requests, positions, puzzle_solutions, user_blocks, featured_puzzles, featured_memory_positions`;
    state.blockedIds = [];
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("lists the user's notified public announcements newest first, in their locale", async () => {
    const enId = await announcement('notice', 'en', 'Notice');
    await announcement('notice', 'ja', 'お知らせ');
    const olderId = await announcement('older', 'en', 'Older');
    await notify(enId, { at: '2026-12-02T00:00:00Z' });
    await notify(olderId, { read: true });

    expect(await listMobileNotifications(userId, 'ja', 1)).toEqual({
      items: [
        expect.objectContaining({ slug: 'notice', title: 'お知らせ', read: false }),
        expect.objectContaining({ slug: 'older', title: 'Older', read: true }),
      ],
      page: 1,
      totalPages: 1,
      unreadCount: 1,
    });
  });

  it('leaves out other types, other users, and announcements the app cannot open', async () => {
    const shown = await announcement('shown', 'en', 'Shown');
    const membersOnly = await announcement('members', 'en', 'Members', {
      visibility: 'members',
    });
    const draft = await announcement('draft', 'en', 'Draft', { status: 'draft' });
    await notify(shown);
    await notify(membersOnly);
    await notify(draft);
    await notify(shown, { type: 'rank_grant' });
    await notify(shown, { user: otherUser });

    const page = await listMobileNotifications(userId, 'en', 1);
    expect(page.items.map((item) => ('slug' in item ? item.slug : item.kind))).toEqual(['shown']);
    expect(page.unreadCount).toBe(1);
    expect(await getMobileUnreadNotificationCount(userId)).toBe(1);
  });

  it('answers one empty page when there is nothing', async () => {
    expect(await listMobileNotifications(userId, 'en', 3)).toEqual({
      items: [],
      page: 1,
      totalPages: 1,
      unreadCount: 0,
    });
  });

  it("marks read every locale variant of one slug, and only the user's", async () => {
    const en = await announcement('notice', 'en', 'Notice');
    const ja = await announcement('notice', 'ja', 'お知らせ');
    const other = await announcement('other', 'en', 'Other');
    await notify(en);
    await notify(ja);
    await notify(other);
    await notify(en, { user: otherUser });

    await markMobileNotificationsRead(userId, { slug: 'notice' });

    expect(await getMobileUnreadNotificationCount(userId)).toBe(1);
    expect(await getMobileUnreadNotificationCount(otherUser)).toBe(1);
  });

  it("marks all read without touching the web's other notifications", async () => {
    const shown = await announcement('shown', 'en', 'Shown');
    const membersOnly = await announcement('members', 'en', 'Members', {
      visibility: 'members',
    });
    await notify(shown);
    await notify(membersOnly);
    await notify(shown, { type: 'follow' });

    await markMobileNotificationsRead(userId, 'all');

    const unread = await client`
      SELECT type, target_id FROM notifications WHERE is_read = false ORDER BY type`;
    expect(unread.map((row) => [row.type, row.target_id])).toEqual([
      ['announcement', membersOnly],
      ['follow', shown],
    ]);
  });
  describe('member notifications', () => {
    const MEMBERS = ['announcement', 'member'] as const;

    async function member(
      name: string,
      extra: { visibility?: string; banned?: boolean; avatarPassed?: boolean } = {}
    ): Promise<string> {
      const id = randomUUID();
      const avatar = `https://cdn.example/${name}.png`;
      await client`
        INSERT INTO profiles (id, username, display_name, profile_visibility, banned_at,
                              avatar_url, avatar_check_url, avatar_check_verdict)
        VALUES (${id}, ${name}, ${name.toUpperCase()}, ${extra.visibility ?? 'public'},
                ${extra.banned ? '2026-12-01T00:00:00Z' : null}, ${avatar},
                ${extra.avatarPassed ? avatar : null}, ${extra.avatarPassed ? 'passed' : null})`;
      return id;
    }

    async function fromMember(
      actorId: string,
      type: string,
      targetType: string | null,
      metadata: Record<string, unknown> = {},
      opts: { at?: string; read?: boolean } = {}
    ): Promise<string> {
      const [row] = await client`
        INSERT INTO notifications (user_id, actor_id, type, target_type, target_id, metadata,
                                   is_read, created_at)
        VALUES (${userId}, ${actorId}, ${type}, ${targetType}, ${randomUUID()},
                ${JSON.stringify(metadata)}::jsonb, ${opts.read ?? false},
                ${opts.at ?? '2026-12-01T00:00:00Z'})
        RETURNING id`;
      return row.id as string;
    }

    const commentOn = (slug: string) => ({
      topicType: 'announcement',
      topicKey: slug,
      postId: randomUUID(),
    });

    it('lists each member kind the app can open, with its actor and destination', async () => {
      await announcement('notice', 'en', 'Notice');
      await announcement('notice', 'ja', 'お知らせ');
      const bob = await member('bob', { avatarPassed: true });
      await fromMember(bob, 'follow', 'user', {}, { at: '2026-12-05T00:00:00Z' });
      await fromMember(bob, 'like', 'member_joined', {}, { at: '2026-12-04T00:00:00Z' });
      await fromMember(
        bob,
        'like',
        'challenge_rank_update',
        { menuType: 'square_colors', leaderboardKey: 'default' },
        { at: '2026-12-03T00:00:00Z' }
      );
      await fromMember(bob, 'like', 'topic_post', commentOn('notice'), {
        at: '2026-12-02T00:00:00Z',
      });
      await fromMember(bob, 'reply', 'topic_post', commentOn('notice'), {
        at: '2026-12-01T00:00:00Z',
        read: true,
      });

      const page = await listMobileNotifications(userId, 'ja', 1, MEMBERS);
      const actor = {
        userId: bob,
        username: 'bob',
        displayName: 'BOB',
        avatarUrl: 'https://cdn.example/bob.png',
      };
      expect(page.items).toEqual([
        expect.objectContaining({ kind: 'follow', actor, read: false }),
        expect.objectContaining({ kind: 'joinLike', actor }),
        expect.objectContaining({
          kind: 'rankUpdateLike',
          actor,
          module: 'square_colors',
          leaderboardKey: 'default',
        }),
        expect.objectContaining({ kind: 'commentLike', actor, slug: 'notice', title: 'お知らせ' }),
        expect.objectContaining({ kind: 'commentReply', slug: 'notice', read: true }),
      ]);
      expect(page.unreadCount).toBe(4);
      expect(await getMobileUnreadNotificationCount(userId, MEMBERS)).toBe(4);
    });

    it('sends nothing of a member to an app that asks for announcements only', async () => {
      const bob = await member('bob');
      await fromMember(bob, 'follow', 'user');

      expect((await listMobileNotifications(userId, 'en', 1)).items).toEqual([]);
      expect(await getMobileUnreadNotificationCount(userId)).toBe(0);
    });

    it('leaves out actors who cannot be named or are blocked, and kinds with no screen', async () => {
      await announcement('members', 'en', 'Members', { visibility: 'members' });
      const shown = await member('shown');
      const hidden = await member('hidden', { visibility: 'private' });
      const banned = await member('banned', { banned: true });
      const blocked = await member('blocked');
      state.blockedIds = [blocked];
      await fromMember(shown, 'follow', 'user');
      await fromMember(hidden, 'follow', 'user');
      await fromMember(banned, 'follow', 'user');
      await fromMember(blocked, 'follow', 'user');
      await fromMember(shown, 'like', 'position', { positionId: randomUUID() });
      await fromMember(shown, 'puzzle_forked', 'position');
      await fromMember(shown, 'like', 'topic_post', {
        topicType: 'opening',
        topicKey: 'e4',
        postId: randomUUID(),
      });
      await fromMember(shown, 'like', 'topic_post', commentOn('members'));
      await fromMember(shown, 'like', 'challenge_rank_update', {
        menuType: 'no_such_module',
        leaderboardKey: 'default',
      });

      const page = await listMobileNotifications(userId, 'en', 1, MEMBERS);
      expect(page.items).toEqual([
        expect.objectContaining({
          kind: 'follow',
          actor: expect.objectContaining({ userId: shown }),
        }),
      ]);
      expect(page.unreadCount).toBe(1);
      // An avatar that never passed its check is not sent.
      expect(page.items[0]).toMatchObject({ actor: { avatarUrl: null } });
    });

    it('marks one notification read by id, and only among those the app shows', async () => {
      const bob = await member('bob');
      const blocked = await member('blocked');
      state.blockedIds = [blocked];
      const follow = await fromMember(bob, 'follow', 'user');
      await fromMember(bob, 'like', 'member_joined');
      const hiddenRow = await fromMember(blocked, 'follow', 'user');

      await markMobileNotificationsRead(userId, { id: follow }, MEMBERS);
      await markMobileNotificationsRead(userId, { id: hiddenRow }, MEMBERS);
      expect(await getMobileUnreadNotificationCount(userId, MEMBERS)).toBe(1);

      await markMobileNotificationsRead(userId, 'all', MEMBERS);
      const unread = await client`SELECT id FROM notifications WHERE is_read = false`;
      expect(unread.map((row) => row.id)).toEqual([hiddenRow]);
    });

    it('leaves member notifications unread when an announcement-only app marks all', async () => {
      const bob = await member('bob');
      await fromMember(bob, 'follow', 'user');

      await markMobileNotificationsRead(userId, 'all');

      expect(await getMobileUnreadNotificationCount(userId, MEMBERS)).toBe(1);
    });

    describe('on published games', () => {
      const GAMES = ['announcement', 'member', 'game'] as const;
      const passed = (column: string) =>
        client.unsafe(`encode(sha256(convert_to(${column}, 'UTF8')), 'hex')`);

      /** A published game; its title and description pass the check unless `checked` is false. */
      async function game(
        authorId: string,
        extra: { checked?: boolean; status?: string } = {}
      ): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO games (id, author_id, title, description, moves, player_color, engine_config,
                             result, engine_kind, engine_elo, move_count, status)
          VALUES (${id}, ${authorId}, 'A game', 'Notes', ${JSON.stringify(['e4'])}::jsonb, 'white',
                  ${JSON.stringify({ kind: 'stockfish', skillLevel: 5 })}::jsonb, 'win',
                  'stockfish', 1500, 1, ${extra.status ?? 'public'})`;
        if (extra.checked !== false) {
          await client`
            UPDATE games SET content_check_verdict = 'passed',
              content_check_hash = ${passed(`title || E'\\n' || coalesce(description, '')`)}
            WHERE id = ${id}`;
        }
        return id;
      }

      /** A comment on `gameId`; its body passes the check unless `checked` is false. */
      async function comment(
        gameId: string,
        authorId: string,
        extra: { parentId?: string; ply?: number | null; checked?: boolean; deleted?: boolean } = {}
      ): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO game_comments (id, game_id, parent_id, ply, author_id, body, deleted_at)
          VALUES (${id}, ${gameId}, ${extra.parentId ?? null}, ${extra.ply ?? null}, ${authorId},
                  ${`Comment ${id}`}, ${extra.deleted ? '2026-12-01T00:00:00Z' : null})`;
        if (extra.checked !== false) {
          await client`
            UPDATE game_comments SET content_check_verdict = 'passed',
              content_check_hash = ${passed('body')}
            WHERE id = ${id}`;
        }
        return id;
      }

      async function about(
        actorId: string,
        type: string,
        targetType: string,
        targetId: string,
        at = '2026-12-01T00:00:00Z'
      ): Promise<void> {
        await client`
          INSERT INTO notifications (user_id, actor_id, type, target_type, target_id, metadata,
                                     created_at)
          VALUES (${userId}, ${actorId}, ${type}, ${targetType}, ${targetId}, '{}'::jsonb, ${at})`;
      }

      it('lists a comment, a reply, a comment like and a game like, opening the game at the move', async () => {
        const bob = await member('bob');
        // The player's own game and comment, both still waiting for the check.
        const own = await game(userId, { checked: false });
        const onGame = await comment(own, bob, { ply: 3 });
        const mine = await comment(own, userId, { ply: 5, checked: false });
        const reply = await comment(own, bob, { parentId: mine, ply: 5 });
        await about(bob, 'new_comment_on_topic', 'game_comment', onGame, '2026-12-04T00:00:00Z');
        await about(bob, 'reply', 'game_comment', reply, '2026-12-03T00:00:00Z');
        await about(bob, 'like', 'game_comment', mine, '2026-12-02T00:00:00Z');
        await about(bob, 'like', 'game', own, '2026-12-01T00:00:00Z');

        const page = await listMobileNotifications(userId, 'en', 1, GAMES);

        const actor = expect.objectContaining({ userId: bob, username: 'bob' });
        expect(page.items).toEqual([
          expect.objectContaining({
            kind: 'gameComment',
            actor,
            gameId: own,
            commentId: onGame,
            ply: 3,
          }),
          expect.objectContaining({
            kind: 'gameCommentReply',
            actor,
            gameId: own,
            commentId: reply,
            ply: 5,
          }),
          expect.objectContaining({
            kind: 'gameCommentLike',
            actor,
            gameId: own,
            commentId: mine,
            ply: 5,
          }),
          expect.objectContaining({ kind: 'gameLike', actor, gameId: own }),
        ]);
        expect(page.unreadCount).toBe(4);
        // An app that does not ask for the game group is not sent them, nor counts them.
        expect((await listMobileNotifications(userId, 'en', 1, MEMBERS)).items).toEqual([]);
        expect(await getMobileUnreadNotificationCount(userId, MEMBERS)).toBe(0);
      });

      it('leaves out what the app would not show the player, and blocked or unnamed actors', async () => {
        const bob = await member('bob');
        const blocked = await member('blocked');
        const hidden = await member('hidden', { visibility: 'private' });
        const bannedAuthor = await member('banned', { banned: true });
        state.blockedIds = [blocked];
        const own = await game(userId);
        const privateGame = await game(userId, { status: 'private' });
        const bannedGame = await game(bannedAuthor);

        const unchecked = await comment(own, bob, { checked: false });
        const deletedParent = await comment(own, userId, { deleted: true });
        const underDeleted = await comment(own, bob, { parentId: deletedParent });
        const reported = await comment(own, bob);
        await client`
          INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash, status)
          VALUES (${userId}, 'game_comment', ${reported}, 'spam', ${randomUUID()}, 'open')`;
        const onBannedGame = await comment(bannedGame, userId);
        const fine = await comment(own, bob);

        await about(bob, 'new_comment_on_topic', 'game_comment', unchecked);
        await about(bob, 'reply', 'game_comment', underDeleted);
        await about(bob, 'new_comment_on_topic', 'game_comment', reported);
        await about(bob, 'like', 'game_comment', onBannedGame);
        await about(bob, 'like', 'game', privateGame);
        await about(blocked, 'like', 'game', own);
        await about(hidden, 'like', 'game', own);
        await about(blocked, 'new_comment_on_topic', 'game_comment', fine);
        // Controls: the same comment from a nameable actor, and a like on the
        // player's comment on another member's checked game, are listed.
        const bobGame = await game(bob);
        const onBobGame = await comment(bobGame, userId);
        await about(bob, 'new_comment_on_topic', 'game_comment', fine, '2026-12-03T00:00:00Z');
        await about(bob, 'like', 'game_comment', onBobGame, '2026-12-02T00:00:00Z');

        const page = await listMobileNotifications(userId, 'en', 1, GAMES);
        expect(
          page.items.map((item) => [item.kind, 'commentId' in item && item.commentId])
        ).toEqual([
          ['gameComment', fine],
          ['gameCommentLike', onBobGame],
        ]);
        expect(await getMobileUnreadNotificationCount(userId, GAMES)).toBe(2);
      });
    });

    describe('on chunks', () => {
      const CHUNKS = ['announcement', 'member', 'chunk'] as const;
      const passed = (expression: string) =>
        client.unsafe(`encode(sha256(convert_to(${expression}, 'UTF8')), 'hex')`);

      /** A chunk by `authorId`; its text passes the check unless `checked` is false. */
      async function chunk(
        authorId: string,
        slug: string,
        extra: { checked?: boolean; deleted?: boolean } = {}
      ): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO chunks (id, user_id, title, slug, representative_fen, status, deleted_at)
          VALUES (${id}, ${authorId}, ${`Title of ${slug}`}, ${slug}, '8/8/8/8/8/8/8/8 w - - 0 1',
                  'draft', ${extra.deleted ? '2026-12-01T00:00:00Z' : null})`;
        if (extra.checked !== false) {
          await client`
            UPDATE chunks SET content_check_verdict = 'passed',
              content_check_hash = ${passed(`title || E'\\n' || coalesce(description, '')`)}
            WHERE id = ${id}`;
        }
        return id;
      }

      /** A comment in the thread of the chunk `slug`. */
      async function post(slug: string, authorId: string): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO topic_posts (id, user_id, topic_type, topic_key, content)
          VALUES (${id}, ${authorId}, 'chunk', ${slug}, 'A comment')`;
        return id;
      }

      /** A pending edit request; its text passes the check unless `checked` is false. */
      async function editRequest(
        chunkId: string,
        proposerId: string,
        extra: { checked?: boolean; status?: string } = {}
      ): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO chunk_edit_requests (id, chunk_id, proposer_id, proposed_title, status)
          VALUES (${id}, ${chunkId}, ${proposerId}, 'A better name', ${extra.status ?? 'pending'})`;
        if (extra.checked !== false) {
          await client`
            UPDATE chunk_edit_requests SET content_check_verdict = 'passed',
              content_check_hash = ${passed(
                `coalesce(proposed_title, '') || E'\\n' || coalesce(proposed_description, '') || E'\\n' || coalesce(comment, '')`
              )}
            WHERE id = ${id}`;
        }
        return id;
      }

      async function about(
        actorId: string,
        type: string,
        targetType: string,
        targetId: string,
        opts: { at?: string; metadata?: Record<string, unknown> } = {}
      ): Promise<void> {
        await client`
          INSERT INTO notifications (user_id, actor_id, type, target_type, target_id, metadata,
                                     created_at)
          VALUES (${userId}, ${actorId}, ${type}, ${targetType}, ${targetId},
                  ${JSON.stringify(opts.metadata ?? {})}::jsonb,
                  ${opts.at ?? '2026-12-01T00:00:00Z'})`;
      }

      const inThread = (slug: string) => ({ topicType: 'chunk', topicKey: slug });

      it('lists each chunk kind with the chunk as it is now, and only to an app that asks', async () => {
        const bob = await member('bob');
        // The player's own chunk, still waiting for the check, renamed since
        // the comment's notification stored its slug.
        const own = await chunk(userId, 'renamed', { checked: false });
        const comment = await post('renamed', bob);
        const request = await editRequest(own, bob);
        const bobs = await chunk(bob, 'bobs');
        const mine = await post('bobs', userId);
        const accepted = await editRequest(bobs, userId, { checked: false });
        await about(bob, 'new_comment_on_topic', 'topic_post', comment, {
          at: '2026-12-06T00:00:00Z',
          metadata: inThread('old-slug'),
        });
        await about(bob, 'like', 'chunk', own, { at: '2026-12-05T00:00:00Z' });
        await about(bob, 'chunk_edit_request_submitted', 'chunk_edit_request', request, {
          at: '2026-12-04T00:00:00Z',
        });
        const reply = randomUUID();
        await about(bob, 'reply', 'topic_post', mine, {
          at: '2026-12-03T00:00:00Z',
          metadata: { ...inThread('bobs'), replyId: reply },
        });
        await about(bob, 'like', 'topic_post', mine, {
          at: '2026-12-02T00:00:00Z',
          metadata: inThread('bobs'),
        });
        await about(bob, 'chunk_edit_request_accepted', 'chunk_edit_request', accepted);

        const page = await listMobileNotifications(userId, 'en', 1, CHUNKS);

        expect(
          page.items.map((item) => [
            item.kind,
            'slug' in item && item.slug,
            'commentId' in item ? item.commentId : null,
          ])
        ).toEqual([
          ['chunkComment', 'renamed', comment],
          ['chunkLike', 'renamed', null],
          ['chunkEditRequest', 'renamed', null],
          ['chunkCommentReply', 'bobs', reply],
          ['chunkCommentLike', 'bobs', mine],
          ['chunkEditRequestAccepted', 'bobs', null],
        ]);
        expect(page.items[0]).toMatchObject({
          title: 'Title of renamed',
          actor: expect.objectContaining({ userId: bob, username: 'bob' }),
        });
        expect(page.unreadCount).toBe(6);
        expect((await listMobileNotifications(userId, 'en', 1, MEMBERS)).items).toEqual([]);
        expect(await getMobileUnreadNotificationCount(userId, MEMBERS)).toBe(0);
      });

      it('leaves out a chunk or a request the app would not show the player', async () => {
        const bob = await member('bob');
        const blocked = await member('blocked');
        const reportedMember = await member('reported');
        state.blockedIds = [blocked];
        const own = await chunk(userId, 'own');
        const deleted = await chunk(userId, 'deleted', { deleted: true });
        await chunk(bob, 'unchecked', { checked: false });
        const onUnchecked = await post('unchecked', userId);
        await client`
          INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash, status)
          VALUES (${userId}, 'user', ${reportedMember}, 'spam', ${randomUUID()}, 'open')`;

        await about(bob, 'like', 'chunk', deleted);
        await about(bob, 'like', 'topic_post', onUnchecked, { metadata: inThread('unchecked') });
        await about(blocked, 'like', 'chunk', own);
        await about(
          bob,
          'chunk_edit_request_submitted',
          'chunk_edit_request',
          await editRequest(own, bob, { checked: false })
        );
        await about(
          reportedMember,
          'chunk_edit_request_submitted',
          'chunk_edit_request',
          await editRequest(own, reportedMember)
        );
        const rude = await member('rude');
        const reportedRequest = await editRequest(own, rude);
        await client`
          INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash, status)
          VALUES (${userId}, 'chunk_edit_request', ${reportedRequest}, 'spam', ${randomUUID()}, 'open')`;
        await about(rude, 'chunk_edit_request_submitted', 'chunk_edit_request', reportedRequest);
        const removed = await member('removed');
        await about(
          removed,
          'chunk_edit_request_submitted',
          'chunk_edit_request',
          await editRequest(own, removed, { status: 'removed' })
        );
        // A like on a comment under an announcement is not a chunk row.
        await about(bob, 'like', 'topic_post', randomUUID(), {
          metadata: { topicType: 'announcement', topicKey: 'notice' },
        });
        // Control: the same chunk liked by a nameable member is listed.
        await about(bob, 'like', 'chunk', own, { at: '2026-12-02T00:00:00Z' });

        const page = await listMobileNotifications(userId, 'en', 1, CHUNKS);
        expect(page.items.map((item) => item.kind)).toEqual(['chunkLike']);
        expect(await getMobileUnreadNotificationCount(userId, CHUNKS)).toBe(1);
      });
    });

    describe('on problems and the comments under them', () => {
      const PROBLEMS = ['announcement', 'member', 'problem'] as const;

      async function problem(
        authorId: string,
        type: 'puzzle' | 'memory',
        extra: { featured?: boolean; deleted?: boolean } = {}
      ): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO positions (id, user_id, title, fen, type, deleted_at)
          VALUES (${id}, ${authorId}, ${`The ${type}`}, '8/8/8/8/8/8/8/K1k5 w - - 0 1', ${type},
                  ${extra.deleted ? '2026-12-01T00:00:00Z' : null})`;
        if (extra.featured) {
          const table = type === 'puzzle' ? 'featured_puzzles' : 'featured_memory_positions';
          await client`INSERT INTO ${client(table)} (position_id) VALUES (${id})`;
        }
        return id;
      }

      type Thread = { topicType: 'position_puzzle' | 'position_memory'; topicKey: string };
      const puzzleThread = (topicKey: string): Thread => ({
        topicType: 'position_puzzle',
        topicKey,
      });

      async function comment(
        thread: Thread,
        authorId: string,
        extra: { root?: string; passed?: boolean; deleted?: boolean } = {}
      ): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO topic_posts (id, user_id, topic_type, topic_key, parent_id, root_post_id,
                                   content, deleted_at, content_check_verdict, content_check_hash)
          VALUES (${id}, ${authorId}, ${thread.topicType}, ${thread.topicKey},
                  ${extra.root ?? null}, ${extra.root ?? null}, 'Text',
                  ${extra.deleted ? '2026-12-01T00:00:00Z' : null},
                  ${extra.passed === false ? null : 'passed'},
                  encode(sha256(convert_to('Text', 'UTF8')), 'hex'))`;
        return id;
      }

      async function about(
        actorId: string,
        type: string,
        targetId: string,
        metadata: Record<string, unknown>,
        targetType = 'topic_post'
      ): Promise<void> {
        await client`
          INSERT INTO notifications (user_id, actor_id, type, target_type, target_id, metadata)
          VALUES (${userId}, ${actorId}, ${type}, ${targetType}, ${targetId},
                  ${JSON.stringify(metadata)}::jsonb)`;
      }

      const list = async () => (await listMobileNotifications(userId, 'en', 1, PROBLEMS)).items;

      it("lists a comment on the player's problem, a reply and a like, and only to an app that asks", async () => {
        const bob = await member('bob');
        // The player's own problem needs no featuring, and their own comment
        // no check.
        const own = await problem(userId, 'memory');
        const ownThread: Thread = { topicType: 'position_memory', topicKey: own };
        const bobs = await problem(bob, 'puzzle', { featured: true });
        const mine = await comment(puzzleThread(bobs), userId, { passed: false });
        const reply = await comment(puzzleThread(bobs), bob, { root: mine });
        await about(bob, 'new_comment_on_topic', await comment(ownThread, bob), { ...ownThread });
        await about(bob, 'reply', mine, { ...puzzleThread(bobs), replyId: reply });
        await about(bob, 'like', mine, { ...puzzleThread(bobs) });

        const items = await list();
        expect(items).toHaveLength(3);
        expect(items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              kind: 'problemComment',
              problemType: 'memoryPosition',
              problemId: own,
              title: 'The memory',
            }),
            expect.objectContaining({
              kind: 'problemCommentReply',
              problemType: 'puzzle',
              problemId: bobs,
              title: 'The puzzle',
            }),
            expect.objectContaining({ kind: 'problemCommentLike', problemId: bobs }),
          ])
        );
        expect(await getMobileUnreadNotificationCount(userId, PROBLEMS)).toBe(3);

        const older = ['announcement', 'member', 'game', 'topic', 'chunk'] as const;
        expect((await listMobileNotifications(userId, 'en', 1, older)).items).toEqual([]);
        expect(await getMobileUnreadNotificationCount(userId, older)).toBe(0);
      });

      it("lists a like on the player's problem of either kind while the problem is live", async () => {
        const bob = await member('bob');
        const carol = await member('carol');
        const puzzle = await problem(userId, 'puzzle');
        const memory = await problem(userId, 'memory');
        const gone = await problem(userId, 'puzzle', { deleted: true });
        await about(
          bob,
          'like',
          puzzle,
          { positionId: puzzle, positionType: 'puzzle' },
          'position'
        );
        // The kind is the problem's own, whether or not the row names it.
        await about(bob, 'like', memory, { positionId: memory }, 'position');
        await about(bob, 'like', gone, { positionId: gone, positionType: 'puzzle' }, 'position');
        await about(bob, 'like', randomUUID(), {}, 'position');
        await about(bob, 'new_position', puzzle, { positionId: puzzle }, 'position');
        await about(carol, 'like', puzzle, { positionId: puzzle }, 'position');
        state.blockedIds = [carol];

        const items = await list();
        expect(items).toHaveLength(2);
        expect(items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              kind: 'problemLike',
              problemType: 'puzzle',
              problemId: puzzle,
              title: 'The puzzle',
            }),
            expect.objectContaining({
              kind: 'problemLike',
              problemType: 'memoryPosition',
              problemId: memory,
              title: 'The memory',
            }),
          ])
        );
        expect(await getMobileUnreadNotificationCount(userId, PROBLEMS)).toBe(2);
        expect(await getMobileUnreadNotificationCount(userId, ['member', 'game', 'topic'])).toBe(0);
      });

      it('waits for the text check of the comment or the reply', async () => {
        const bob = await member('bob');
        const own = puzzleThread(await problem(userId, 'puzzle'));
        const mine = await comment(own, userId);
        const unchecked = await comment(own, bob, { passed: false });
        const uncheckedReply = await comment(own, bob, { root: mine, passed: false });
        await about(bob, 'new_comment_on_topic', unchecked, own);
        await about(bob, 'reply', mine, { ...own, replyId: uncheckedReply });
        expect(await list()).toEqual([]);

        await client`UPDATE topic_posts SET content_check_verdict = 'passed'`;
        expect((await list()).map((item) => item.kind).sort()).toEqual([
          'problemComment',
          'problemCommentReply',
        ]);
      });

      it('leaves out a problem the app does not offer the player, a comment that is gone and a blocked member', async () => {
        const bob = await member('bob');
        const carol = await member('carol');
        const notFeatured = puzzleThread(await problem(bob, 'puzzle'));
        const gone = puzzleThread(await problem(userId, 'puzzle', { deleted: true }));
        const own = puzzleThread(await problem(userId, 'puzzle'));
        const mine = await comment(own, userId);
        await about(bob, 'like', await comment(notFeatured, userId), notFeatured);
        await about(bob, 'like', await comment(gone, userId), gone);
        await about(bob, 'like', await comment(own, userId, { deleted: true }), own);
        await about(bob, 'like', mine, { ...own, topicType: 'position_memory' });
        await about(bob, 'like', mine, { ...own, topicKey: 'not-a-uuid' });
        await about(carol, 'like', mine, own);
        state.blockedIds = [carol];

        expect(await list()).toEqual([]);
        expect(await getMobileUnreadNotificationCount(userId, PROBLEMS)).toBe(0);
      });

      describe('tag suggestions', () => {
        const SUGGESTIONS = ['problemEditRequest'] as const;

        /** A suggestion by `proposerId`; its reason passed the check unless `extra` says otherwise. */
        async function suggestion(
          positionId: string,
          proposerId: string,
          extra: { comment?: string | null; passed?: boolean; status?: string } = {}
        ): Promise<string> {
          const id = randomUUID();
          const comment = extra.comment === undefined ? 'Because' : extra.comment;
          await client`
            INSERT INTO position_edit_requests (id, position_id, proposer_id, proposed_theme_ids,
                                                proposed_chunk_ids, comment, status,
                                                content_check_verdict, content_check_hash)
            VALUES (${id}, ${positionId}, ${proposerId},
                    ${JSON.stringify([randomUUID()])}::text::jsonb, '[]'::jsonb, ${comment},
                    ${extra.status ?? 'pending'},
                    ${extra.passed === false || comment === null ? null : 'passed'},
                    ${comment === null ? null : createHash('sha256').update(comment).digest('hex')})`;
          return id;
        }

        const submitted = (actorId: string, requestId: string) =>
          about(actorId, 'position_edit_request_submitted', requestId, {}, 'position_edit_request');

        const suggestions = async () =>
          (await listMobileNotifications(userId, 'en', 1, SUGGESTIONS)).items;

        it("lists a suggestion for the player's problem and the acceptance of their own, and only to an app that asks", async () => {
          const bob = await member('bob');
          const own = await problem(userId, 'memory');
          const bobs = await problem(bob, 'puzzle', { featured: true });
          await submitted(bob, await suggestion(own, bob));
          // A suggestion without a reason has nothing to wait for.
          await submitted(bob, await suggestion(own, bob, { comment: null, status: 'rejected' }));
          await about(
            bob,
            'position_edit_request_accepted',
            await suggestion(bobs, userId, { status: 'accepted', passed: false }),
            {},
            'position_edit_request'
          );

          const items = await suggestions();
          expect(items).toHaveLength(3);
          expect(items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                kind: 'positionEditRequest',
                problemType: 'memoryPosition',
                problemId: own,
                title: 'The memory',
              }),
              expect.objectContaining({
                kind: 'positionEditRequestAccepted',
                problemType: 'puzzle',
                problemId: bobs,
                title: 'The puzzle',
              }),
            ])
          );
          expect(await getMobileUnreadNotificationCount(userId, SUGGESTIONS)).toBe(3);

          // An app from before the suggestions asks for `problem` and gets none of them.
          expect(await list()).toEqual([]);
          expect(await getMobileUnreadNotificationCount(userId, PROBLEMS)).toBe(0);
        });

        it('leaves out a suggestion the app does not list to the author, and a problem it does not offer', async () => {
          const bob = await member('bob');
          const carol = await member('carol');
          const reportedMember = await member('reported');
          const own = await problem(userId, 'puzzle');
          // One member holds one pending suggestion per problem, so each case has its own sender.
          const hasty = await member('hasty');
          await submitted(hasty, await suggestion(own, hasty, { passed: false }));
          await submitted(bob, await suggestion(own, bob, { status: 'removed' }));
          const reportedSuggestion = await suggestion(own, bob);
          await submitted(bob, reportedSuggestion);
          await submitted(reportedMember, await suggestion(own, reportedMember));
          for (const [targetType, targetId] of [
            ['position_edit_request', reportedSuggestion],
            ['user', reportedMember],
          ]) {
            await client`
              INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash)
              VALUES (${userId}, ${targetType!}, ${targetId!}, 'spam', ${randomUUID()})`;
          }
          await submitted(carol, await suggestion(own, carol));
          state.blockedIds = [carol];
          const gone = await problem(userId, 'puzzle', { deleted: true });
          await submitted(bob, await suggestion(gone, bob));
          await submitted(bob, randomUUID());

          expect(await suggestions()).toEqual([]);
          expect(await getMobileUnreadNotificationCount(userId, SUGGESTIONS)).toBe(0);
        });
      });
    });

    describe('topic notifications', () => {
      const TOPICS = ['topic'] as const;

      /** A post or reply whose text passed the check unless `passed` is false. */
      async function post(
        authorId: string,
        extra: { root?: string; passed?: boolean; deleted?: boolean; type?: string } = {}
      ): Promise<string> {
        const id = randomUUID();
        await client`
          INSERT INTO topic_posts (id, user_id, topic_type, topic_key, parent_id, root_post_id,
                                   content, deleted_at, content_check_verdict, content_check_hash)
          VALUES (${id}, ${authorId}, ${extra.type ?? 'square'}, 'e4', ${extra.root ?? null},
                  ${extra.root ?? null}, 'Text',
                  ${extra.deleted ? '2026-12-01T00:00:00Z' : null},
                  ${extra.passed === false ? null : 'passed'},
                  encode(sha256(convert_to('Text', 'UTF8')), 'hex'))`;
        return id;
      }

      async function about(
        actorId: string,
        type: string,
        targetId: string,
        metadata: Record<string, unknown> = {}
      ): Promise<void> {
        await client`
          INSERT INTO notifications (user_id, actor_id, type, target_type, target_id, metadata)
          VALUES (${userId}, ${actorId}, ${type}, 'topic_post', ${targetId},
                  ${JSON.stringify({ topicType: 'square', topicKey: 'e4', ...metadata })}::jsonb)`;
      }

      const kinds = async () =>
        (await listMobileNotifications(userId, 'en', 1, TOPICS)).items.map((item) => item.kind);

      it("lists a reply, a like and a followed member's post, each opening the top of its thread", async () => {
        const bob = await member('bob');
        const mine = await post(userId, { passed: false });
        const reply = await post(bob, { root: mine });
        const myReply = await post(userId, { root: mine });
        const bobsPost = await post(bob);
        await about(bob, 'new_comment_on_topic', mine, { replyId: reply });
        await about(bob, 'like', myReply);
        await about(bob, 'new_post', bobsPost);

        const { items } = await listMobileNotifications(userId, 'en', 1, TOPICS);

        expect(items).toHaveLength(3);
        expect(items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              kind: 'postComment',
              topicKind: 'squares',
              topicKey: 'e4',
              postId: mine,
              commentId: reply,
            }),
            expect.objectContaining({ kind: 'postLike', postId: mine, commentId: myReply }),
            expect.objectContaining({ kind: 'followedPost', postId: bobsPost }),
          ])
        );
        expect(await getMobileUnreadNotificationCount(userId, TOPICS)).toBe(3);
      });

      it('sends none of them to an app that did not ask for the group', async () => {
        const bob = await member('bob');
        await about(bob, 'new_post', await post(bob));

        expect((await listMobileNotifications(userId, 'en', 1, ['member', 'game'])).items).toEqual(
          []
        );
        expect(await getMobileUnreadNotificationCount(userId, ['member', 'game'])).toBe(0);
      });

      it('waits for the text check of the post and of the reply', async () => {
        const bob = await member('bob');
        const mine = await post(userId);
        await about(bob, 'new_post', await post(bob, { passed: false }));
        await about(bob, 'new_comment_on_topic', mine, {
          replyId: await post(bob, { root: mine, passed: false }),
        });
        await about(bob, 'reply', mine, { replyId: 'not-a-uuid' });

        expect(await kinds()).toEqual([]);
      });

      it('leaves out a post that is gone, of a topic without a screen, or by a blocked member', async () => {
        const bob = await member('bob');
        const carol = await member('carol');
        await about(bob, 'new_post', await post(bob, { deleted: true }));
        await about(bob, 'new_post', await post(bob), { topicType: 'chunk' });
        await about(bob, 'like', randomUUID());
        await about(carol, 'new_post', await post(carol));
        state.blockedIds = [carol];

        expect(await kinds()).toEqual([]);
      });

      it('marks only the shown rows read', async () => {
        const bob = await member('bob');
        await about(bob, 'new_post', await post(bob));
        await about(bob, 'new_post', await post(bob, { passed: false }));

        await markMobileNotificationsRead(userId, 'all', TOPICS);

        const rows = await client`SELECT is_read FROM notifications ORDER BY is_read`;
        expect(rows.map((row) => row.is_read)).toEqual([false, true]);
      });
    });
  });
});
