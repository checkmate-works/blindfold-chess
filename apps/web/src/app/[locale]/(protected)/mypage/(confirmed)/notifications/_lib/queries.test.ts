import { type SQL, sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockChain } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

const rows: unknown[] = [];
const chain = mockChain(rows);
const select = vi.fn((_fields: Record<string, SQL>) => chain);

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: { select },
}));
vi.mock('@/lib/moderation/block');
vi.mock('@/lib/notifications/announcement-read', () => ({
  announcementStillListed: () => sql`still_listed`,
}));

const { notifications } = await import('@/lib/db');
const { excludeBlockedAuthors } = await import('@/lib/moderation/block');
const { getNotifications, getUnreadCount, getUnreadCounts } = await import('./queries');

const RECIPIENT = '11111111-1111-1111-1111-111111111111';

/** `cond` as SQL text with its parameters written in place. */
function toText(cond: SQL): string {
  const { sql: text, params } = new PgDialect().sqlToQuery(cond);
  return text.replace(/\$(\d+)/g, (_, n) => `'${String(params[Number(n) - 1])}'`);
}

/** The SQL text of every condition handed to the chain's `where`. */
function whereSqls(): string[] {
  const where = chain.where as ReturnType<typeof vi.fn>;
  return where.mock.calls.map(([cond]) => toText(cond));
}

beforeEach(() => {
  vi.mocked(excludeBlockedAuthors).mockClear().mockResolvedValue(undefined);
  (chain.where as ReturnType<typeof vi.fn>).mockClear();
  select.mockClear();
  rows.length = 0;
});

describe('getNotifications', () => {
  it('leaves out notifications whose actor is in a block with the recipient', async () => {
    vi.mocked(excludeBlockedAuthors).mockResolvedValue(sql`blocked_filter` as never);

    await getNotifications(RECIPIENT, 1);

    expect(excludeBlockedAuthors).toHaveBeenCalledWith(notifications.actorId, RECIPIENT);
    // Both the count that sizes the pager and the page itself.
    const sqls = whereSqls();
    expect(sqls).toHaveLength(2);
    for (const s of sqls) expect(s).toContain('blocked_filter');
  });

  it('leaves out announcement notifications, from the pager as from the page', async () => {
    await getNotifications(RECIPIENT, 1);

    const sqls = whereSqls();
    expect(sqls).toHaveLength(2);
    for (const s of sqls) expect(s).toContain(`"notifications"."type" <> 'announcement'`);
  });
});

describe('getUnreadCounts', () => {
  it('counts each tab separately, in one query', async () => {
    rows.push({ personal: 2, announcements: 1 });

    expect(await getUnreadCounts(RECIPIENT)).toEqual({ personal: 2, announcements: 1 });

    expect(select).toHaveBeenCalledTimes(1);
    const { personal, announcements } = select.mock.calls[0][0];
    expect(toText(personal)).toContain(`"type" <> 'announcement'`);
    expect(toText(announcements)).toContain(`"type" = 'announcement'`);
  });

  it('counts only unread notifications the tabs would show', async () => {
    vi.mocked(excludeBlockedAuthors).mockResolvedValueOnce(sql`blocked_filter` as never);
    rows.push({ personal: 0, announcements: 0 });

    await getUnreadCounts(RECIPIENT);

    const [where] = whereSqls();
    expect(where).toContain('blocked_filter');
    expect(where).toContain('still_listed');
    expect(where).toContain(`"is_read" = 'false'`);
  });
});

describe('getUnreadCount', () => {
  it('counts only the notifications the list would show', async () => {
    vi.mocked(excludeBlockedAuthors).mockResolvedValueOnce(sql`blocked_filter` as never);

    await getUnreadCount(RECIPIENT);

    expect(excludeBlockedAuthors).toHaveBeenCalledWith(notifications.actorId, RECIPIENT);
    expect(whereSqls().at(-1)).toContain('blocked_filter');
    expect(whereSqls().at(-1)).toContain('still_listed');
  });
});
