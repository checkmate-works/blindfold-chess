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
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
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
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE announcements, notifications`;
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
    expect(page.items.map((item) => item.slug)).toEqual(['shown']);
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
});
