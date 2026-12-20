import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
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
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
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
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE announcements, notifications, profiles`;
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
  });
});
