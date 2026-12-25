import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { getNotifications, getUnreadCount, getUnreadCounts } from './queries';

// Runs only through `pnpm --filter web test:db`, against isolated tables in
// the local Supabase.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/moderation/block');
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  ...(await vi.importActual('@/lib/db/profile-select')),
  get db() {
    return state.db;
  },
}));

const schemaName = `notification_queries_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const userId = randomUUID();
const otherUser = randomUUID();

async function announcement(slug: string, locale: string, status = 'published'): Promise<string> {
  const [row] = await client`
    INSERT INTO announcements (slug, title, content, locale, status, published_at)
    VALUES (${slug}, ${slug}, 'Body', ${locale}, ${status}, now())
    RETURNING id`;
  return row.id as string;
}

async function notify(
  type: string,
  targetId: string | null,
  opts: { user?: string; read?: boolean } = {}
): Promise<void> {
  await client`
    INSERT INTO notifications (user_id, type, target_type, target_id, is_read)
    VALUES (${opts.user ?? userId}, ${type}, ${targetId ? 'announcement' : null}, ${targetId},
            ${opts.read ?? false})`;
}

describe('notification tabs in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE announcements (LIKE public.announcements INCLUDING ALL)`;
    await client`CREATE TABLE notifications (LIKE public.notifications INCLUDING ALL)`;
    await client`CREATE TABLE profiles (LIKE public.profiles INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE announcements, notifications, profiles`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('lists everything but announcements on the personal tab', async () => {
    await notify('announcement', await announcement('notice', 'en'));
    await notify('rank_grant', null);
    await notify('follow', null, { read: true });
    await notify('follow', null, { user: otherUser });

    const { items, totalPages } = await getNotifications(userId);

    expect(items.map((item) => item.type).sort()).toEqual(['follow', 'rank_grant']);
    expect(totalPages).toBe(1);
  });

  it('counts the unread of each tab separately, and both on the bell', async () => {
    await notify('announcement', await announcement('notice', 'en'));
    await notify('announcement', await announcement('seen', 'en'), { read: true });
    await notify('rank_grant', null);
    await notify('follow', null);
    await notify('follow', null, { user: otherUser });

    expect(await getUnreadCounts(userId)).toEqual({ personal: 2, announcements: 1 });
    expect(await getUnreadCount(userId)).toBe(3);
  });

  it('counts an announcement once however many languages it is written in', async () => {
    const en = await announcement('notice', 'en');
    await announcement('notice', 'ja');
    await notify('announcement', en);

    expect(await getUnreadCounts(userId)).toEqual({ personal: 0, announcements: 1 });
    expect(await getUnreadCount(userId)).toBe(1);
  });

  it('counts no announcement that was unpublished or deleted, on the bell or on a tab', async () => {
    await notify('announcement', await announcement('draft', 'en', 'draft'));
    await notify('announcement', randomUUID());

    expect(await getUnreadCounts(userId)).toEqual({ personal: 0, announcements: 0 });
    expect(await getUnreadCount(userId)).toBe(0);
  });

  it('answers zeros when there is nothing', async () => {
    expect(await getUnreadCounts(userId)).toEqual({ personal: 0, announcements: 0 });
  });
});
