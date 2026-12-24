import * as Sentry from '@sentry/nextjs';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';
import { reportNotificationKey } from '@/lib/moderation/reports/notification-key';
import { closeOpenReports } from '@/lib/moderation/reports/resolve';
import { submitContentReport } from '@/lib/moderation/reports/submit';

import { notifyAdminsOfAnnouncementComment } from './announcement-comment';
import { DELIVERY_NEEDS_REVIEW_AFTER_MS, deliverAdminDigests } from './digest';
import {
  countUnreadAdminNotifications,
  listAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
  pruneAdminNotifications,
} from './inbox';
import { notifyAdmins, resolveAdminNotification } from './notify';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose tables copy the real ones: the shared `public`
// tables are never touched. What is checked here is what only PostgreSQL can
// show: the partial unique index, the advisory locks under concurrency, and
// that a retried email is the stored one.
const state = vi.hoisted(() => ({ db: undefined as unknown, send: vi.fn() }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
vi.mock('resend', () => ({
  Resend: vi.fn(function Resend() {
    return { emails: { send: state.send } };
  }),
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { submitContentReportRequest: {} },
  checkRateLimit: async () => ({ success: true }),
}));
vi.mock('@/lib/moderation/reports/targets', () => ({
  loadReportTarget: async () => ({
    authorId: null,
    authorUsername: null,
    snapshot: { title: null, body: 'text', context: {}, attachments: [] },
    contentHash: 'a'.repeat(64),
  }),
}));

const schemaName = `admin_notifications_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 10,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const db = () => state.db as ReturnType<typeof drizzle>;
/** The same connection, as the application's `db` type that `notifyAdmins` takes. */
const executor = () => state.db as Parameters<typeof notifyAdmins>[0];

type Row = {
  id: string;
  kind: string;
  urgency: string;
  dedupe_key: string | null;
  target_type: string | null;
  target_id: string | null;
  read_at: Date | null;
  resolved_at: Date | null;
  emailed_at: Date | null;
  reminded_at: Date | null;
  created_at: Date;
};

// Once Drizzle wraps the client, the client hands timestamps back as text
// and takes them as text, so the raw queries below convert both ways.
const TIMESTAMPS = ['read_at', 'resolved_at', 'emailed_at', 'reminded_at', 'created_at'] as const;
const at = (date: Date): string => date.toISOString();

async function rows(): Promise<Row[]> {
  const raw = await client<Record<string, unknown>[]>`
    SELECT * FROM admin_notifications ORDER BY created_at, id
  `;
  return raw.map((row) => {
    const parsed = { ...row };
    for (const column of TIMESTAMPS) {
      parsed[column] = row[column] === null ? null : new Date(row[column] as string);
    }
    return parsed as Row;
  });
}

/** Writes a notification as of `createdAt`, as an event at that time would have. */
async function notifyAt(
  createdAt: Date,
  input: Parameters<typeof notifyAdmins>[1]
): Promise<string> {
  const before = await client<{ id: string }[]>`SELECT id FROM admin_notifications`;
  await notifyAdmins(executor(), input);
  const known = new Set(before.map((row) => row.id));
  const after = await client<{ id: string }[]>`SELECT id FROM admin_notifications`;
  const { id } = after.find((row) => !known.has(row.id))!;
  await client`UPDATE admin_notifications SET created_at = ${at(createdAt)} WHERE id = ${id}`;
  return id;
}

function report(reporterId: string, targetId: string) {
  return submitContentReport({
    reporterId,
    targetType: 'topic_post',
    targetId,
    reason: 'spam',
    details: null,
  });
}

function closeAll(targetId: string) {
  return db().transaction(async (tx) => {
    const open = await client<{ id: string }[]>`
      SELECT id FROM content_reports WHERE target_id = ${targetId} AND status = 'open'
    `;
    return closeOpenReports(tx as never, {
      reportIds: open.map((row) => row.id),
      targetType: 'topic_post',
      targetId,
      status: 'actioned',
      resolvedBy: randomUUID(),
      resolvedAt: new Date(),
    });
  });
}

/** 03:00 UTC: outside the daily summary's window, so only the hourly email is in play. */
const HOURLY = new Date('2030-03-10T03:00:00.000Z');
/** 00:00 UTC: the first run of the daily summary's window. */
const DAILY = new Date('2030-03-10T00:00:00.000Z');
const HOUR = 60 * 60 * 1000;

describe('admin notifications in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of [
      'admin_notifications',
      'admin_notification_deliveries',
      'content_reports',
      'user_roles',
    ]) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE admin_notifications, admin_notification_deliveries, content_reports, user_roles`;
    state.send.mockReset().mockResolvedValue({ data: { id: 'email' }, error: null });
    vi.stubEnv('MODERATION_NOTIFY_EMAIL', 'moderation@example.com');
    vi.stubEnv('CONTACT_TO_EMAIL', 'contact@example.com');
    vi.stubEnv('CONTACT_FROM_EMAIL', 'noreply@example.com');
    vi.stubEnv('RESEND_API_KEY', 're_test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  describe('notifyAdminsOfAnnouncementComment', () => {
    const comment = (authorId: string) =>
      db().transaction((tx) => notifyAdminsOfAnnouncementComment(tx as never, authorId));

    it('writes a notification for a member, with or without a role row, naming nobody', async () => {
      const withRoleRow = randomUUID();
      await client`INSERT INTO user_roles (user_id, role) VALUES (${withRoleRow}, 'user')`;

      await comment(withRoleRow);
      await comment(randomUUID());

      const written = await rows();
      expect(written).toHaveLength(2);
      for (const row of written) {
        expect(row).toMatchObject({
          kind: 'announcement_comment',
          urgency: 'info',
          target_type: null,
          target_id: null,
        });
      }
    });

    it('writes nothing for a comment by an admin', async () => {
      const adminId = randomUUID();
      await client`INSERT INTO user_roles (user_id, role) VALUES (${adminId}, 'admin')`;

      await comment(adminId);

      expect(await rows()).toHaveLength(0);
    });
  });

  describe('notifyAdmins', () => {
    it('writes an event kind already resolved, a row per call, with the urgency of its definition', async () => {
      await notifyAdmins(executor(), { kind: 'member_block' });
      await notifyAdmins(executor(), { kind: 'member_block' });

      const written = await rows();
      expect(written).toHaveLength(2);
      for (const row of written) {
        expect(row).toMatchObject({
          kind: 'member_block',
          urgency: 'info',
          dedupe_key: null,
          target_type: null,
          target_id: null,
          read_at: null,
          emailed_at: null,
        });
        expect(row.resolved_at).not.toBeNull();
      }
    });

    it('writes a tracked kind once per key while it is unresolved, and again after it was resolved', async () => {
      const targetId = randomUUID();
      const input = {
        kind: 'content_report' as const,
        target: { type: 'topic_post', id: targetId },
        dedupeKey: reportNotificationKey('topic_post', targetId),
      };
      expect(await notifyAdmins(executor(), input)).toBe(true);
      expect(await notifyAdmins(executor(), input)).toBe(false);
      expect(await rows()).toHaveLength(1);

      await db().transaction((tx) =>
        resolveAdminNotification(tx as never, input.dedupeKey, async () => true)
      );
      expect(await notifyAdmins(executor(), input)).toBe(true);

      const [first, second] = await rows();
      expect(first!.resolved_at).not.toBeNull();
      expect(first!.read_at).not.toBeNull();
      expect(second).toMatchObject({ resolved_at: null, read_at: null, target_id: targetId });
    });

    it('refuses a tracked kind without a key rather than writing a row nothing can resolve', async () => {
      await expect(notifyAdmins(executor(), { kind: 'content_report' })).rejects.toThrow(
        'dedupeKey'
      );
      expect(await rows()).toHaveLength(0);
    });

    it('writes nothing when the caller\u2019s transaction rolls back', async () => {
      await expect(
        db().transaction(async (tx) => {
          await notifyAdmins(tx as never, { kind: 'member_block' });
          await notifyAdmins(tx as never, {
            kind: 'content_report',
            dedupeKey: 'report:topic_post:rolled-back',
          });
          throw new Error('the event failed');
        })
      ).rejects.toThrow('the event failed');
      expect(await rows()).toHaveLength(0);
    });

    it('keeps a time the moderator read it when the work is resolved later', async () => {
      await notifyAdmins(executor(), { kind: 'content_report', dedupeKey: 'report:topic_post:x' });
      const [{ id }] = await rows();
      await markAdminNotificationRead(id);
      const readAt = (await rows())[0]!.read_at;

      await db().transaction((tx) =>
        resolveAdminNotification(tx as never, 'report:topic_post:x', async () => true)
      );
      const [row] = await rows();
      expect(row!.read_at).toEqual(readAt);
      expect(row!.resolved_at).not.toBeNull();
    });
  });

  describe('a reported target, from the report to its resolution', () => {
    it('has one notification however many members report it, resolved and read when the reports are closed', async () => {
      const targetId = randomUUID();
      await Promise.all(Array.from({ length: 6 }, () => report(randomUUID(), targetId)));

      expect(await client`SELECT count(*)::int AS n FROM content_reports`).toEqual([{ n: 6 }]);
      const opened = await rows();
      expect(opened).toHaveLength(1);
      expect(opened[0]).toMatchObject({
        kind: 'content_report',
        urgency: 'action',
        target_type: 'topic_post',
        target_id: targetId,
        read_at: null,
        resolved_at: null,
      });
      expect(await countUnreadAdminNotifications()).toBe(1);

      expect(await closeAll(targetId)).toHaveLength(6);
      const [closed] = await rows();
      expect(closed!.resolved_at).not.toBeNull();
      expect(closed!.read_at).not.toBeNull();
      expect(await countUnreadAdminNotifications()).toBe(0);
    });

    it('stays unresolved while a report the moderator did not review is still open', async () => {
      const targetId = randomUUID();
      await report(randomUUID(), targetId);
      const reviewed = await client<{ id: string }[]>`SELECT id FROM content_reports`;
      await report(randomUUID(), targetId);

      await db().transaction((tx) =>
        closeOpenReports(tx as never, {
          reportIds: reviewed.map((r) => r.id),
          targetType: 'topic_post',
          targetId,
          status: 'dismissed',
          resolvedBy: randomUUID(),
          resolvedAt: new Date(),
        })
      );
      expect(await rows()).toMatchObject([{ resolved_at: null, read_at: null }]);
    });

    it('gets a new notification when it is reported again after being resolved', async () => {
      const targetId = randomUUID();
      await report(randomUUID(), targetId);
      await closeAll(targetId);
      await report(randomUUID(), targetId);

      const all = await rows();
      expect(all).toHaveLength(2);
      expect(all.filter((row) => row.resolved_at === null)).toHaveLength(1);
      expect(await countUnreadAdminNotifications()).toBe(1);
    });

    it('never leaves an open report without an unresolved notification when a report races the resolution', async () => {
      // Each round: one report is open, then a second report and the closing
      // of everything open run at once. Whichever wins, an open report must
      // end up with a notification that is still unresolved.
      for (let round = 0; round < 15; round++) {
        const targetId = randomUUID();
        await report(randomUUID(), targetId);
        await Promise.all([report(randomUUID(), targetId), closeAll(targetId)]);

        const [{ open }] = await client<{ open: number }[]>`
          SELECT count(*)::int AS open FROM content_reports
          WHERE target_id = ${targetId} AND status = 'open'
        `;
        const [{ unresolved }] = await client<{ unresolved: number }[]>`
          SELECT count(*)::int AS unresolved FROM admin_notifications
          WHERE target_id = ${targetId} AND resolved_at IS NULL
        `;
        expect({ round, unresolved }).toEqual({ round, unresolved: open > 0 ? 1 : 0 });
      }
    });
  });

  describe('the inbox', () => {
    it('lists newest first, filters to unread, and marks read for everyone', async () => {
      const older = await notifyAt(new Date('2030-03-01T00:00:00Z'), { kind: 'member_block' });
      const newer = await notifyAt(new Date('2030-03-02T00:00:00Z'), { kind: 'avatar_flagged' });

      const all = await listAdminNotifications({ filter: 'all', page: 1, pageSize: 10 });
      expect(all.rows.map((row) => row.id)).toEqual([newer, older]);
      expect(all.totalCount).toBe(2);

      await markAdminNotificationRead(newer);
      const unread = await listAdminNotifications({ filter: 'unread', page: 1, pageSize: 10 });
      expect(unread.rows.map((row) => row.id)).toEqual([older]);
      expect(unread.totalCount).toBe(1);
      expect(await countUnreadAdminNotifications()).toBe(1);
    });

    it('marks all read only up to the time the page was rendered', async () => {
      const seen = await notifyAt(new Date('2030-03-01T00:00:00Z'), { kind: 'member_block' });
      const arrivedLater = await notifyAt(new Date('2030-03-01T00:10:00Z'), {
        kind: 'member_block',
      });

      await markAllAdminNotificationsRead(new Date('2030-03-01T00:05:00Z'));
      const unread = await listAdminNotifications({ filter: 'unread', page: 1, pageSize: 10 });
      expect(unread.rows.map((row) => row.id)).toEqual([arrivedLater]);
      expect(seen).not.toBe(arrivedLater);
    });

    it('prunes what was read and resolved over 90 days ago, and nothing that still stands for work', async () => {
      const now = new Date('2030-06-30T00:00:00Z');
      const longAgo = new Date('2030-03-01T00:00:00Z');
      const oldRead = await notifyAt(longAgo, { kind: 'member_block' });
      const oldUnread = await notifyAt(longAgo, { kind: 'member_block' });
      const oldReadUnresolved = await notifyAt(longAgo, {
        kind: 'content_report',
        dedupeKey: 'report:topic_post:still-open',
      });
      const recentRead = await notifyAt(new Date('2030-06-01T00:00:00Z'), { kind: 'member_block' });
      await client`UPDATE admin_notifications SET read_at = created_at + interval '1 hour' WHERE id IN ${client([oldRead, oldReadUnresolved, recentRead])}`;
      await client`
        INSERT INTO admin_notification_deliveries (digest, payload, notification_ids, reminder_ids, sent_at, created_at)
        VALUES ('info', '{}', '[]', '[]', ${at(longAgo)}, ${at(longAgo)}), ('action', '{}', '[]', '[]', NULL, ${at(longAgo)})
      `;

      await pruneAdminNotifications(now);

      expect((await rows()).map((row) => row.id).sort()).toEqual(
        [oldUnread, oldReadUnresolved, recentRead].sort()
      );
      expect(await client`SELECT digest, sent_at FROM admin_notification_deliveries`).toEqual([
        { digest: 'action', sent_at: null },
      ]);
    });
  });

  describe('the hourly email', () => {
    it('counts the unmailed, unread action notifications by kind, links to list pages only, and stamps them', async () => {
      const reported = randomUUID();
      await report(randomUUID(), reported);
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      const bannedMember = randomUUID();
      await notifyAdmins(executor(), {
        kind: 'ban_subscription_not_canceled',
        target: { type: 'user', id: bannedMember },
      });
      await notifyAdmins(executor(), { kind: 'member_block' });

      const result = await deliverAdminDigests(HOURLY);

      expect(result).toEqual({
        configured: true,
        action: { sent: true, newCount: 4, reminderCount: 0 },
        info: { sent: false, newCount: 0, reminderCount: 0 },
      });
      expect(state.send).toHaveBeenCalledTimes(1);
      const [email, options] = state.send.mock.calls[0]!;
      expect(email).toMatchObject({
        from: 'noreply@example.com',
        to: 'moderation@example.com',
        subject: '[Blindfold Chess] 4 new items need attention',
      });
      expect(email.html).toContain('1 reported target');
      expect(email.html).toContain('2 flagged avatars');
      expect(email.html).toContain('/admin/reports"');
      expect(email.html).toContain('/admin/notifications"');
      expect(email.html).toContain('Every report must be reviewed within 24 hours');
      // Counts and list links only: no id of a target or a member.
      expect(email.html).not.toContain(reported);
      expect(email.html).not.toContain(bannedMember);
      expect(email.html).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);

      const [delivery] = await client`SELECT id, sent_at FROM admin_notification_deliveries`;
      expect(options).toEqual({ idempotencyKey: `admin-notifications/${delivery!.id}` });
      expect(new Date(delivery!.sent_at)).toEqual(HOURLY);

      const stamped = await rows();
      expect(stamped.filter((row) => row.urgency === 'action' && row.emailed_at)).toHaveLength(4);
      expect(stamped.find((row) => row.kind === 'member_block')!.emailed_at).toBeNull();
    });

    it('sends nothing when nothing is new, and does not mail what was already mailed or read', async () => {
      expect((await deliverAdminDigests(HOURLY)).action.sent).toBe(false);

      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      await deliverAdminDigests(HOURLY);
      const readInThePanel = await notifyAt(HOURLY, { kind: 'post_text_flagged' });
      await markAdminNotificationRead(readInThePanel);
      state.send.mockClear();

      const later = await deliverAdminDigests(new Date(HOURLY.getTime() + HOUR));
      expect(later.action).toEqual({ sent: false, newCount: 0, reminderCount: 0 });
      expect(state.send).not.toHaveBeenCalled();
      expect(await client`SELECT count(*)::int AS n FROM admin_notification_deliveries`).toEqual([
        { n: 1 },
      ]);
    });

    it('resends the stored email under the same key after a failed send, leaving later notifications for the next', async () => {
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      state.send.mockResolvedValueOnce({ data: null, error: { message: 'Resend is down' } });

      await expect(deliverAdminDigests(HOURLY)).rejects.toThrow('Resend is down');
      expect((await rows())[0]!.emailed_at).toBeNull();
      const failedCall = state.send.mock.calls[0]!;

      // Something new arrives before the retry: the retry must still be the
      // email the key was issued for, byte for byte.
      await notifyAdmins(executor(), { kind: 'post_text_flagged' });
      const retryAt = new Date(HOURLY.getTime() + HOUR);
      const retried = await deliverAdminDigests(retryAt);

      expect(retried.action).toEqual({ sent: true, newCount: 1, reminderCount: 0 });
      expect(state.send.mock.calls[1]).toEqual(failedCall);
      const afterRetry = await rows();
      expect(afterRetry.find((row) => row.kind === 'avatar_flagged')!.emailed_at).toEqual(retryAt);
      expect(afterRetry.find((row) => row.kind === 'post_text_flagged')!.emailed_at).toBeNull();

      const next = await deliverAdminDigests(new Date(HOURLY.getTime() + 2 * HOUR));
      expect(next.action).toEqual({ sent: true, newCount: 1, reminderCount: 0 });
      expect(state.send.mock.calls[2]![0].subject).toContain('1 new item needs attention');
      expect(state.send.mock.calls[2]![1]).not.toEqual(failedCall[1]);
    });

    it('resends the stored email when Resend accepted it but the completion was not written', async () => {
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      await client.unsafe(
        `CREATE FUNCTION fail_stamp() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'stamp failed'; END $$;
         CREATE TRIGGER fail_stamp BEFORE UPDATE ON admin_notification_deliveries FOR EACH ROW EXECUTE FUNCTION fail_stamp();`
      );
      try {
        await expect(deliverAdminDigests(HOURLY)).rejects.toThrow();
      } finally {
        await client.unsafe(
          'DROP TRIGGER fail_stamp ON admin_notification_deliveries; DROP FUNCTION fail_stamp();'
        );
      }
      // Nothing was stamped: the stamps and the completion are one transaction.
      expect((await rows())[0]!.emailed_at).toBeNull();

      await deliverAdminDigests(new Date(HOURLY.getTime() + HOUR));
      expect(state.send).toHaveBeenCalledTimes(2);
      expect(state.send.mock.calls[1]).toEqual(state.send.mock.calls[0]);
      expect((await rows())[0]!.emailed_at).not.toBeNull();
    });

    it('writes one delivery when two runs overlap', async () => {
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      await Promise.all([deliverAdminDigests(HOURLY), deliverAdminDigests(HOURLY)]);

      expect(await client`SELECT count(*)::int AS n FROM admin_notification_deliveries`).toEqual([
        { n: 1 },
      ]);
      // Both runs may have sent, but only the one stored email under its one key.
      for (const call of state.send.mock.calls) expect(call).toEqual(state.send.mock.calls[0]);
    });

    it('reminds once about a tracked notification still unresolved after 12 hours, even one marked read', async () => {
      const targetId = randomUUID();
      const reportedAt = new Date(HOURLY.getTime() - 13 * HOUR);
      const id = await notifyAt(reportedAt, {
        kind: 'content_report',
        target: { type: 'topic_post', id: targetId },
        dedupeKey: reportNotificationKey('topic_post', targetId),
      });
      await client`UPDATE admin_notifications SET emailed_at = ${at(reportedAt)}, read_at = ${at(reportedAt)} WHERE id = ${id}`;
      // An event kind of the same age has no end to wait for and is not reminded about.
      const flagged = await notifyAt(reportedAt, { kind: 'avatar_flagged' });
      await client`UPDATE admin_notifications SET emailed_at = ${at(reportedAt)} WHERE id = ${flagged}`;

      const result = await deliverAdminDigests(HOURLY);
      expect(result.action).toEqual({ sent: true, newCount: 0, reminderCount: 1 });
      const [email] = state.send.mock.calls[0]!;
      expect(email.subject).toBe('[Blindfold Chess] 1 item waiting over 12 hours');
      expect(email.html).toContain('the oldest for 13 hours');
      expect(email.html).toContain('1 reported target');
      expect((await rows()).find((row) => row.id === id)!.reminded_at).toEqual(HOURLY);

      state.send.mockClear();
      await deliverAdminDigests(new Date(HOURLY.getTime() + HOUR));
      expect(state.send).not.toHaveBeenCalled();
    });

    it('does not remind about a notification that was resolved, or one younger than 12 hours', async () => {
      const resolved = randomUUID();
      await report(randomUUID(), resolved);
      await closeAll(resolved);
      await report(randomUUID(), randomUUID());
      await client`UPDATE admin_notifications SET emailed_at = now(), created_at = ${at(new Date(HOURLY.getTime() - 13 * HOUR))} WHERE resolved_at IS NOT NULL`;
      await client`UPDATE admin_notifications SET emailed_at = now(), created_at = ${at(new Date(HOURLY.getTime() - 11 * HOUR))} WHERE resolved_at IS NULL`;

      expect((await deliverAdminDigests(HOURLY)).action.sent).toBe(false);
    });

    it('counts a notification first mailed when already 12 hours old as new only, with no reminder an hour later', async () => {
      const id = await notifyAt(new Date(HOURLY.getTime() - 20 * HOUR), {
        kind: 'content_report',
        dedupeKey: 'report:topic_post:late',
      });

      expect((await deliverAdminDigests(HOURLY)).action).toEqual({
        sent: true,
        newCount: 1,
        reminderCount: 0,
      });
      expect((await rows()).find((row) => row.id === id)).toMatchObject({
        emailed_at: HOURLY,
        reminded_at: HOURLY,
      });
      state.send.mockClear();
      await deliverAdminDigests(new Date(HOURLY.getTime() + HOUR));
      expect(state.send).not.toHaveBeenCalled();
    });

    it('stops resending a delivery pending for 23 hours and asks for a person', async () => {
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      state.send.mockResolvedValue({ data: null, error: { message: 'Resend is down' } });
      await expect(deliverAdminDigests(HOURLY)).rejects.toThrow('Resend is down');
      state.send.mockClear();

      await expect(
        deliverAdminDigests(new Date(HOURLY.getTime() + DELIVERY_NEEDS_REVIEW_AFTER_MS))
      ).rejects.toThrow('requires operator reconciliation');
      expect(state.send).not.toHaveBeenCalled();
      expect(Sentry.captureMessage).toHaveBeenCalledWith(
        'admin-notifications-delivery-needs-review',
        expect.objectContaining({ level: 'error' })
      );
    });
  });

  describe('the daily summary', () => {
    it('counts the unmailed info notifications once a day, read or not, and says nothing of who', async () => {
      await notifyAdmins(executor(), { kind: 'member_block' });
      await notifyAdmins(executor(), { kind: 'member_block' });
      const [first] = await rows();
      await markAdminNotificationRead(first!.id);

      expect((await deliverAdminDigests(HOURLY)).info.sent).toBe(false);
      expect(state.send).not.toHaveBeenCalled();

      const result = await deliverAdminDigests(DAILY);
      expect(result.info).toEqual({ sent: true, newCount: 2, reminderCount: 0 });
      const [email] = state.send.mock.calls[0]!;
      expect(email.subject).toBe('[Blindfold Chess] Daily summary: 2 new blocks between members');
      expect(email.html).toContain('/admin/activity-log?action=block"');
      expect(email.html).toContain('already in effect');
      expect(email.html).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
      expect((await rows()).every((row) => row.emailed_at !== null)).toBe(true);
    });

    it('is written once in the day\u2019s window, and a block made after it waits for the next day', async () => {
      await notifyAdmins(executor(), { kind: 'member_block' });
      await deliverAdminDigests(DAILY);
      await notifyAdmins(executor(), { kind: 'member_block' });
      state.send.mockClear();

      // The later runs of the same window, and the rest of the day.
      for (const hours of [1, 2, 3, 12, 23]) {
        await deliverAdminDigests(new Date(DAILY.getTime() + hours * HOUR));
      }
      expect(state.send).not.toHaveBeenCalled();

      const nextDay = await deliverAdminDigests(new Date(DAILY.getTime() + 24 * HOUR));
      expect(nextDay.info).toEqual({ sent: true, newCount: 1, reminderCount: 0 });
    });

    it('is made up for by the next run of the window when the first run failed outright', async () => {
      await notifyAdmins(executor(), { kind: 'member_block' });
      // 00:00 never ran. 01:00 and 02:00 are still in the window; 03:00 is not.
      expect((await deliverAdminDigests(new Date(DAILY.getTime() + 3 * HOUR))).info.sent).toBe(
        false
      );
      expect((await deliverAdminDigests(new Date(DAILY.getTime() + 2 * HOUR))).info.sent).toBe(
        true
      );
    });

    it('resends a pending summary at any hour, with the stored payload', async () => {
      await notifyAdmins(executor(), { kind: 'member_block' });
      state.send.mockResolvedValueOnce({ data: null, error: { message: 'Resend is down' } });
      await expect(deliverAdminDigests(DAILY)).rejects.toThrow('Resend is down');

      await notifyAdmins(executor(), { kind: 'member_block' });
      const retried = await deliverAdminDigests(new Date(DAILY.getTime() + 5 * HOUR));
      expect(retried.info).toEqual({ sent: true, newCount: 1, reminderCount: 0 });
      expect(state.send.mock.calls[1]).toEqual(state.send.mock.calls[0]);
    });

    it('still sends the hourly email in a run whose daily summary fails', async () => {
      await notifyAdmins(executor(), { kind: 'member_block' });
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      state.send.mockImplementation(async (email: { subject: string }) =>
        email.subject.includes('Daily summary')
          ? { data: null, error: { message: 'summary refused' } }
          : { data: { id: 'email' }, error: null }
      );

      await expect(deliverAdminDigests(DAILY)).rejects.toThrow('summary refused');
      expect((await rows()).find((row) => row.kind === 'avatar_flagged')!.emailed_at).toEqual(
        DAILY
      );
    });
  });

  describe('missing mail settings', () => {
    it.each(['CONTACT_FROM_EMAIL', 'RESEND_API_KEY'])(
      'sends and stamps nothing without %s, and warns with variable names only',
      async (variable) => {
        vi.stubEnv(variable, '');
        await notifyAdmins(executor(), { kind: 'avatar_flagged' });

        const result = await deliverAdminDigests(DAILY);
        expect(result.configured).toBe(false);
        expect(state.send).not.toHaveBeenCalled();
        expect(await client`SELECT count(*)::int AS n FROM admin_notification_deliveries`).toEqual([
          { n: 0 },
        ]);
        expect(Sentry.captureMessage).toHaveBeenCalledWith(
          'admin-notifications-notify-unconfigured',
          { level: 'warning', extra: { missing: [variable] } }
        );

        // Once the settings exist, what waited is mailed.
        vi.stubEnv(variable, variable === 'RESEND_API_KEY' ? 're_test' : 'noreply@example.com');
        expect((await deliverAdminDigests(HOURLY)).action.sent).toBe(true);
      }
    );

    it('falls back to CONTACT_TO_EMAIL when MODERATION_NOTIFY_EMAIL is unset', async () => {
      vi.stubEnv('MODERATION_NOTIFY_EMAIL', '');
      await notifyAdmins(executor(), { kind: 'avatar_flagged' });
      await deliverAdminDigests(HOURLY);
      expect(state.send.mock.calls[0]![0].to).toBe('contact@example.com');
    });
  });
});
