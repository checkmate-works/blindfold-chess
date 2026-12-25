import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';
import { captureError } from '@/lib/sentry/capture-error';

import {
  hasAnnouncementNotification,
  notifyAllUsersOfAnnouncement,
} from './announcement-notification';

// Runs only through `pnpm --filter web test:db`. Only the local Supabase is
// used, with isolated tables, so no real profile gets a notification.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
vi.mock('@/lib/sentry/capture-error');

const schemaName = `announcement_notification_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 2,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

let en: string;
let ja: string;
let other: string;

async function addMember(account: { deleted?: boolean; banned?: boolean } = {}): Promise<string> {
  const id = randomUUID();
  const now = new Date().toISOString();
  await client`
    INSERT INTO profiles (id, username, deleted_at, banned_at)
    VALUES (${id}, ${`u_${id.slice(0, 8)}`}, ${account.deleted ? now : null},
            ${account.banned ? now : null})`;
  return id;
}

describe('announcement notifications in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE announcements (LIKE public.announcements INCLUDING ALL)`;
    await client`CREATE TABLE notifications (LIKE public.notifications INCLUDING ALL)`;
    await client`CREATE TABLE profiles (LIKE public.profiles INCLUDING ALL)`;
    state.db = drizzle(client);
  });

  beforeEach(async () => {
    vi.mocked(captureError).mockClear();
    await client`TRUNCATE announcements, notifications, profiles`;
    const rows = await client`
      INSERT INTO announcements (slug, title, content, locale, status, published_at)
      VALUES ('notice', 'Notice', 'Body', 'en', 'published', now()),
             ('notice', 'Oshirase', 'Body', 'ja', 'published', now()),
             ('other', 'Other', 'Body', 'en', 'published', now())
      RETURNING id`;
    [en, ja, other] = rows.map((row) => row.id as string);
  });

  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('gives every member in use one unread row, and deleted or banned members none', async () => {
    const members = [await addMember(), await addMember(), await addMember()];
    await addMember({ deleted: true });
    await addMember({ banned: true });

    await notifyAllUsersOfAnnouncement(en, 'notice', 'Notice');

    expect(captureError).not.toHaveBeenCalled();
    const rows = await client`
      SELECT user_id, actor_id, type, target_type, target_id, metadata, is_read, created_at
      FROM notifications`;
    expect(rows.map((row) => row.user_id).sort()).toEqual([...members].sort());
    for (const row of rows) {
      expect(row).toMatchObject({
        actor_id: null,
        type: 'announcement',
        target_type: 'announcement',
        target_id: en,
        metadata: { slug: 'notice', title: 'Notice' },
        is_read: false,
      });
      expect(row.created_at).not.toBeNull();
    }
  });

  it('counts an announcement as sent whichever language version it was sent from', async () => {
    await addMember();
    expect(await hasAnnouncementNotification('notice')).toBe(false);

    await notifyAllUsersOfAnnouncement(ja, 'notice', 'Oshirase');

    expect(await hasAnnouncementNotification('notice')).toBe(true);
    expect(await hasAnnouncementNotification('other')).toBe(false);
  });

  it('does not take another type of notification for the announcement being sent', async () => {
    await client`
      INSERT INTO notifications (user_id, type, target_type, target_id)
      VALUES (${randomUUID()}, 'like', 'announcement', ${other})`;

    expect(await hasAnnouncementNotification('other')).toBe(false);
  });

  it('writes no row and reports the error when the statement fails', async () => {
    await addMember();

    await notifyAllUsersOfAnnouncement('not-a-uuid', 'notice', 'Notice');

    expect(captureError).toHaveBeenCalledTimes(1);
    expect(await client`SELECT id FROM notifications`).toHaveLength(0);
    expect(await hasAnnouncementNotification('notice')).toBe(false);
  });
});
