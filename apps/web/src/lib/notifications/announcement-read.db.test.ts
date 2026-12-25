import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  getUnreadAnnouncementSlugs,
  hasUnreadAnnouncement,
  markAnnouncementRead,
} from './announcement-read';

// Runs only through `pnpm --filter web test:db`, against isolated tables in
// the local Supabase.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `announcement_read_test_${randomUUID().replaceAll('-', '')}`;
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
  extra: { visibility?: string; status?: string } = {}
): Promise<string> {
  const [row] = await client`
    INSERT INTO announcements (slug, title, content, locale, status, visibility, published_at)
    VALUES (${slug}, ${slug}, 'Body', ${locale}, ${extra.status ?? 'published'},
            ${extra.visibility ?? 'public'}, now())
    RETURNING id`;
  return row.id as string;
}

async function notify(
  targetId: string,
  opts: { user?: string; type?: string; read?: boolean } = {}
): Promise<string> {
  const [row] = await client`
    INSERT INTO notifications (user_id, type, target_type, target_id, is_read)
    VALUES (${opts.user ?? userId}, ${opts.type ?? 'announcement'}, 'announcement', ${targetId},
            ${opts.read ?? false})
    RETURNING id`;
  return row.id as string;
}

async function unreadIds(): Promise<string[]> {
  const rows = await client`SELECT id FROM notifications WHERE is_read = false`;
  return rows.map((row) => row.id as string);
}

describe('announcement read state in PostgreSQL', () => {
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

  it('is unread by slug, whichever language the notification was sent from', async () => {
    const en = await announcement('notice', 'en');
    await announcement('notice', 'ja');
    await notify(en);

    expect(await getUnreadAnnouncementSlugs(userId)).toEqual(new Set(['notice']));
    expect(await hasUnreadAnnouncement(userId, 'notice')).toBe(true);
  });

  it('names a slug once when several of its languages were notified', async () => {
    await notify(await announcement('notice', 'en'));
    await notify(await announcement('notice', 'ja'));

    expect([...(await getUnreadAnnouncementSlugs(userId))]).toEqual(['notice']);
  });

  it('is not unread when no notification was sent, or it was read or sent to someone else', async () => {
    await announcement('silent', 'en');
    await notify(await announcement('read', 'en'), { read: true });
    await notify(await announcement('others', 'en'), { user: otherUser });

    expect(await getUnreadAnnouncementSlugs(userId)).toEqual(new Set());
    for (const slug of ['silent', 'read', 'others']) {
      expect(await hasUnreadAnnouncement(userId, slug)).toBe(false);
    }
  });

  it('counts a members-only announcement, but not an unpublished or deleted one', async () => {
    await notify(await announcement('members', 'en', { visibility: 'members_only' }));
    await notify(await announcement('draft', 'en', { status: 'draft' }));
    await notify(randomUUID());

    expect(await getUnreadAnnouncementSlugs(userId)).toEqual(new Set(['members']));
    expect(await hasUnreadAnnouncement(userId, 'draft')).toBe(false);
  });

  it("reads every language's row of the slug, and nothing else", async () => {
    const en = await announcement('notice', 'en');
    const ja = await announcement('notice', 'ja');
    const other = await announcement('other', 'en');
    await notify(en);
    await notify(ja);
    const kept = [
      await notify(other),
      await notify(en, { user: otherUser }),
      await notify(en, { type: 'like' }),
    ];

    await markAnnouncementRead(userId, 'notice');

    expect((await unreadIds()).sort()).toEqual(kept.sort());
    expect(await hasUnreadAnnouncement(userId, 'notice')).toBe(false);
    expect(await hasUnreadAnnouncement(otherUser, 'notice')).toBe(true);
  });

  it('reads an announcement that was unpublished while it was open', async () => {
    await notify(await announcement('draft', 'en', { status: 'draft' }));

    await markAnnouncementRead(userId, 'draft');

    expect(await unreadIds()).toEqual([]);
  });
});
