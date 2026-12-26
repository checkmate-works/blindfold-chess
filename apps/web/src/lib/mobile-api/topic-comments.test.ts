import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import type { TopicCommentRow } from './topic-comments';

/** What each query was asked: its rendered WHERE, ORDER BY and LIMIT. */
type Captured = { where?: string; orderBy?: string; limit?: number };
let commentQuery: Captured = {};
let reportQuery: Captured = {};
let commentRows: Record<string, unknown>[] = [];
let reportRows: { targetId: string }[] = [];
let reportFailure: Error | null = null;

function render(query: SQL): string {
  return new PgDialect().sqlToQuery(query).sql.replace(/\s+/g, ' ');
}

/** A Drizzle-shaped select chain that records the clauses and resolves to canned rows. */
function selectChain(fields: Record<string, unknown>) {
  const isReports = 'targetId' in fields;
  const captured = isReports ? reportQuery : commentQuery;
  const resolve = () => {
    if (isReports && reportFailure) throw reportFailure;
    return isReports ? reportRows : commentRows;
  };
  const chain = {
    from: () => chain,
    leftJoin: () => chain,
    innerJoin: () => chain,
    where: (condition: SQL) => {
      captured.where = render(condition);
      return chain;
    },
    orderBy: (...columns: SQL[]) => {
      captured.orderBy = columns.map((column) => render(column as SQL)).join(', ');
      return chain;
    },
    limit: (n: number) => {
      captured.limit = n;
      return chain;
    },
    then: (onFulfilled: (rows: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve().then(resolve).then(onFulfilled, onRejected),
  };
  return chain;
}

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: { select: (fields: Record<string, unknown>) => selectChain(fields) },
}));
vi.mock('@/lib/moderation/block');
vi.mock('@/lib/db/like-queries', () => ({ getLikeMetaMap: vi.fn() }));
vi.mock('./post-attachments', () => ({ loadMobilePostAttachments: vi.fn() }));

const { getBlockedUserIds } = await import('@/lib/moderation/block');
const { getLikeMetaMap } = await import('@/lib/db/like-queries');
const { loadMobilePostAttachments } = await import('./post-attachments');
const {
  isMobileTopicCommentShown,
  loadMobileTopicComments,
  MOBILE_COMMENTS_MAX_ROWS,
  shownTopicCommentsInOrder,
  toMobileTopicComment,
} = await import('./topic-comments');

const VIEWER = 'viewer-id';
const TOPIC = { topicType: 'announcement', topicKey: 'coin-retirement' };

/** The rows as the app is sent them, with no likes and no attachments. */
function toMobileTopicComments(
  rows: readonly TopicCommentRow[],
  viewerId: string,
  blockedIds: readonly string[],
  reportedIds: readonly string[]
) {
  return shownTopicCommentsInOrder(rows, viewerId, blockedIds, reportedIds).map((comment) =>
    toMobileTopicComment(comment, viewerId, undefined, new Map())
  );
}

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute));

function row(overrides: Partial<TopicCommentRow> = {}): TopicCommentRow {
  return {
    id: 'c1',
    userId: 'author-id',
    parentId: null,
    content: 'Nice change',
    createdAt: at(0),
    updatedAt: at(0),
    username: 'author',
    displayName: 'The Author',
    checkedAvatarUrl: 'https://storage.test/checked.webp',
    banned: false,
    textPassed: true,
    isSpoiler: false,
    ...overrides,
  };
}

const ids = (comments: { id: string }[]) => comments.map((comment) => comment.id);

describe('toMobileTopicComments', () => {
  it('marks only a comment its author said contains the solution', () => {
    const [plain, spoiler] = toMobileTopicComments(
      [row(), row({ id: 'c2', createdAt: at(1), updatedAt: at(1), isSpoiler: true })],
      VIEWER,
      [],
      []
    );
    expect(plain).not.toHaveProperty('spoiler');
    expect(spoiler).toMatchObject({ id: 'c2', spoiler: true });
  });

  it("names another member's comment by id, the two names and the checked avatar only", () => {
    const extra = {
      ...row({ createdAt: at(0), updatedAt: at(0) }),
      flair: 'flair text',
      avatarUrl: 'https://cdn.test/unchecked.webp',
    };

    expect(toMobileTopicComments([extra], VIEWER, [], [])).toEqual([
      {
        id: 'c1',
        threadId: null,
        body: 'Nice change',
        createdAt: at(0).toISOString(),
        edited: false,
        author: {
          userId: 'author-id',
          username: 'author',
          displayName: 'The Author',
          avatarUrl: 'https://storage.test/checked.webp',
        },
        self: false,
        likeCount: 0,
        liked: false,
        checked: true,
      },
    ]);
  });

  it("leaves out another member's comment whose text has not passed, whatever the query returned", () => {
    expect(toMobileTopicComments([row({ textPassed: false })], VIEWER, [], [])).toEqual([]);
  });

  it("sends the viewer's own comment before its check, marked as not checked", () => {
    const [comment] = toMobileTopicComments(
      [row({ userId: VIEWER, textPassed: false })],
      VIEWER,
      [],
      []
    );

    expect(comment).toMatchObject({ self: true, checked: false });
  });

  it('sends no avatar for one that did not pass the check', () => {
    const [comment] = toMobileTopicComments([row({ checkedAvatarUrl: null })], VIEWER, [], []);

    expect(comment?.author?.avatarUrl).toBeNull();
  });

  it("marks the viewer's own comment as self with no author, whatever their profile", () => {
    const own = row({ userId: VIEWER, username: null, displayName: null, banned: true });

    const [comment] = toMobileTopicComments([own], VIEWER, [], []);

    expect(comment).toMatchObject({ id: 'c1', self: true, author: null });
  });

  it.each([
    ['a deleted account', row({ userId: null, username: null, displayName: null })],
    ['a private profile', row({ username: null, displayName: null, checkedAvatarUrl: null })],
    ['a suspended author', row({ banned: true })],
  ])('leaves out a comment by %s', (_label, comment) => {
    expect(toMobileTopicComments([comment], VIEWER, [], [])).toEqual([]);
  });

  it('leaves out a comment whose author is in a block relationship with the viewer', () => {
    expect(toMobileTopicComments([row()], VIEWER, ['someone-else', 'author-id'], [])).toEqual([]);
  });

  it('leaves out a comment the viewer has an open report on', () => {
    const rows = [row({ id: 'c1' }), row({ id: 'c2', createdAt: at(1), updatedAt: at(1) })];

    expect(ids(toMobileTopicComments(rows, VIEWER, [], ['c1']))).toEqual(['c2']);
  });

  it('drops a reply, and the replies under it, when its parent is not shown', () => {
    const rows = [
      row({ id: 'top', banned: true }),
      row({ id: 'reply', parentId: 'top', createdAt: at(1), updatedAt: at(1) }),
      row({
        id: 'nested',
        parentId: 'reply',
        createdAt: at(2),
        updatedAt: at(2),
      }),
    ];

    expect(toMobileTopicComments(rows, VIEWER, [], [])).toEqual([]);
  });

  it('drops the subtree under a hidden reply but keeps its siblings', () => {
    const rows = [
      row({ id: 'top' }),
      row({ id: 'hidden', parentId: 'top', createdAt: at(1), updatedAt: at(1) }),
      row({
        id: 'under',
        parentId: 'hidden',
        createdAt: at(2),
        updatedAt: at(2),
      }),
      row({
        id: 'sibling',
        parentId: 'top',
        createdAt: at(3),
        updatedAt: at(3),
      }),
    ];

    expect(ids(toMobileTopicComments(rows, VIEWER, [], ['hidden']))).toEqual(['top', 'sibling']);
  });

  it('drops a reply whose parent is not among the rows read (deleted, unchecked or too old)', () => {
    const orphan = row({ id: 'reply', parentId: 'gone' });

    expect(toMobileTopicComments([orphan], VIEWER, [], [])).toEqual([]);
  });

  it('threads a reply under the top-level comment above it, however deep it is', () => {
    const rows = [
      row({ id: 'top' }),
      row({ id: 'direct', parentId: 'top', createdAt: at(1), updatedAt: at(1) }),
      row({
        id: 'nested',
        parentId: 'direct',
        createdAt: at(2),
        updatedAt: at(2),
      }),
    ];

    const comments = toMobileTopicComments(rows, VIEWER, [], []);

    expect(comments.map((comment) => [comment.id, comment.threadId])).toEqual([
      ['top', null],
      ['direct', 'top'],
      ['nested', 'top'],
    ]);
  });

  it('marks a comment edited only when it was updated after it was created', () => {
    const rows = [
      row({ id: 'same', createdAt: at(0), updatedAt: at(0) }),
      row({ id: 'later', createdAt: at(1), updatedAt: at(5) }),
    ];

    const comments = toMobileTopicComments(rows, VIEWER, [], []);

    expect(comments.map((comment) => [comment.id, comment.edited])).toEqual([
      ['same', false],
      ['later', true],
    ]);
  });

  it('orders top-level comments oldest first, each followed by its replies oldest first', () => {
    // Handed over newest first, as the query reads them.
    const rows = [
      row({ id: 'b-reply-2', parentId: 'b', createdAt: at(6), updatedAt: at(6) }),
      row({ id: 'a-reply-2', parentId: 'a', createdAt: at(5), updatedAt: at(5) }),
      row({ id: 'b-reply-1', parentId: 'b', createdAt: at(4), updatedAt: at(4) }),
      row({ id: 'a-reply-1', parentId: 'a', createdAt: at(3), updatedAt: at(3) }),
      row({ id: 'b', createdAt: at(2), updatedAt: at(2) }),
      row({ id: 'a', createdAt: at(1), updatedAt: at(1) }),
    ];

    expect(ids(toMobileTopicComments(rows, VIEWER, [], []))).toEqual([
      'a',
      'a-reply-1',
      'a-reply-2',
      'b',
      'b-reply-1',
      'b-reply-2',
    ]);
  });
});

describe("shownTopicCommentsInOrder for one post's thread", () => {
  const thread = (rows: TopicCommentRow[], blocked: string[] = []) =>
    shownTopicCommentsInOrder(rows, VIEWER, blocked, [], 'post').map(({ row: r, threadId }) => ({
      id: r.id,
      threadId,
    }));
  const post = row({ id: 'post' });

  it('leaves the post out and stands its direct replies where top-level comments do', () => {
    expect(
      thread([
        post,
        row({ id: 'r2', parentId: 'post', createdAt: at(2) }),
        row({ id: 'r1', parentId: 'post', createdAt: at(1) }),
        row({ id: 'r1a', parentId: 'r1', createdAt: at(3) }),
        row({ id: 'r1b', parentId: 'r1a', createdAt: at(4) }),
      ])
    ).toEqual([
      { id: 'r1', threadId: null },
      { id: 'r1a', threadId: 'r1' },
      { id: 'r1b', threadId: 'r1' },
      { id: 'r2', threadId: null },
    ]);
  });

  it('sends nothing when the post itself is not shown or not among the rows', () => {
    const reply = row({ id: 'r1', parentId: 'post', createdAt: at(1) });
    expect(thread([row({ id: 'post', textPassed: false }), reply])).toEqual([]);
    expect(thread([post, reply], ['author-id'])).toEqual([]);
    expect(thread([reply])).toEqual([]);
  });

  it('sends nothing when the id names a reply, not a top-level post', () => {
    expect(
      thread([row({ id: 'post', parentId: 'above' }), row({ id: 'r1', parentId: 'post' })])
    ).toEqual([]);
  });
});

describe('loadMobileTopicComments', () => {
  beforeEach(() => {
    commentQuery = {};
    reportQuery = {};
    commentRows = [];
    reportRows = [];
    reportFailure = null;
    vi.mocked(getBlockedUserIds).mockReset().mockResolvedValue([]);
    vi.mocked(getLikeMetaMap).mockReset().mockResolvedValue(new Map());
    vi.mocked(loadMobilePostAttachments).mockReset().mockResolvedValue(new Map());
  });

  it("reads only live comments on the topic's thread whose current text passed the check", async () => {
    await loadMobileTopicComments(VIEWER, TOPIC);

    const where = commentQuery.where ?? '';
    expect(where).toContain('"topic_posts"."topic_type" = $');
    expect(where).toContain('"topic_posts"."topic_key" = $');
    expect(where).toContain('"topic_posts"."deleted_at" is null');
    // The passed verdict must be bound to the hash of the text the row holds
    // now, so an unchecked, flagged or since-edited comment is not read.
    expect(where).toContain(`"topic_posts"."content_check_verdict" = 'passed'`);
    expect(where).toContain(
      `"topic_posts"."content_check_hash" = encode(sha256(convert_to("topic_posts"."content", 'UTF8')), 'hex')`
    );
  });

  it("reads only one post and the replies under it for that post's thread, the post first", async () => {
    await loadMobileTopicComments(VIEWER, {
      ...TOPIC,
      threadRootId: '11111111-1111-4111-8111-111111111111',
    });

    expect(commentQuery.where).toContain(
      '("topic_posts"."id" = $3 or "topic_posts"."root_post_id" = $4)'
    );
    expect(commentQuery.orderBy).toMatch(/^"topic_posts"."id" = \$1 desc, /);
    expect(reportQuery.where).toContain('"topic_posts"."root_post_id" =');
  });

  it('reads nothing for a thread whose id is not a UUID', async () => {
    commentRows = [{ id: 'c1' }];

    expect(await loadMobileTopicComments(VIEWER, { ...TOPIC, threadRootId: 'x' })).toEqual({
      comments: [],
    });
    expect(commentQuery.where).toBeUndefined();
  });

  it('reads at most the newest MOBILE_COMMENTS_MAX_ROWS comments', async () => {
    await loadMobileTopicComments(VIEWER, TOPIC);

    expect(commentQuery.limit).toBe(MOBILE_COMMENTS_MAX_ROWS);
    expect(commentQuery.orderBy).toContain('"topic_posts"."created_at" desc');
  });

  it("reads only the viewer's open reports on topic posts of this thread", async () => {
    await loadMobileTopicComments(VIEWER, TOPIC);

    const where = reportQuery.where ?? '';
    expect(where).toContain('"content_reports"."reporter_id" = $');
    expect(where).toContain('"content_reports"."status" = $');
    expect(where).toContain('"content_reports"."target_type" = $');
    expect(where).toContain('"topic_posts"."topic_key" = $');
  });

  it('applies the blocks and reports it read to the rows', async () => {
    commentRows = [
      {
        ...row({ id: 'kept' }),
        bannedAt: null,
      },
      { ...row({ id: 'blocked', userId: 'blocked-id' }), bannedAt: null },
      { ...row({ id: 'reported', userId: 'other-id' }), bannedAt: null },
      { ...row({ id: 'suspended', userId: 'banned-id' }), bannedAt: at(0) },
    ];
    reportRows = [{ targetId: 'reported' }];
    vi.mocked(getBlockedUserIds).mockResolvedValue(['blocked-id']);

    const result = await loadMobileTopicComments(VIEWER, TOPIC);

    expect(ids(result.comments)).toEqual(['kept']);
    expect(getBlockedUserIds).toHaveBeenCalledWith(VIEWER);
  });

  it("throws rather than answer when the viewer's blocks cannot be read", async () => {
    vi.mocked(getBlockedUserIds).mockRejectedValue(new Error('blocks failed'));

    await expect(loadMobileTopicComments(VIEWER, TOPIC)).rejects.toThrow('blocks failed');
  });

  it("throws rather than answer when the viewer's reports cannot be read", async () => {
    reportFailure = new Error('reports failed');

    await expect(loadMobileTopicComments(VIEWER, TOPIC)).rejects.toThrow('reports failed');
  });
});

describe('loadMobileTopicComments: likes and attachments', () => {
  beforeEach(() => {
    commentQuery = {};
    reportQuery = {};
    reportRows = [];
    reportFailure = null;
    commentRows = [{ ...row({ id: 'kept' }), bannedAt: null }];
    vi.mocked(getBlockedUserIds).mockReset().mockResolvedValue([]);
    vi.mocked(getLikeMetaMap).mockReset().mockResolvedValue(new Map());
    vi.mocked(loadMobilePostAttachments).mockReset().mockResolvedValue(new Map());
  });

  it('asks for the likes and attachments of the shown comments only', async () => {
    commentRows = [
      { ...row({ id: 'kept' }), bannedAt: null },
      { ...row({ id: 'suspended', userId: 'banned-id' }), bannedAt: at(0) },
    ];

    await loadMobileTopicComments(VIEWER, TOPIC);

    expect(getLikeMetaMap).toHaveBeenCalledWith('topic_post', ['kept'], VIEWER);
    expect(loadMobilePostAttachments).toHaveBeenCalledWith(['kept']);
  });

  it("carries each comment's likes and what of its attachments may be sent", async () => {
    vi.mocked(getLikeMetaMap).mockResolvedValue(
      new Map([['kept', { likeCount: 3, likedByMe: true }]])
    );
    vi.mocked(loadMobilePostAttachments).mockResolvedValue(new Map([['kept', { hasOther: true }]]));

    const { comments } = await loadMobileTopicComments(VIEWER, TOPIC);

    expect(comments[0]).toMatchObject({
      likeCount: 3,
      liked: true,
      attachments: { hasOther: true },
    });
  });
});

describe('isMobileTopicCommentShown', () => {
  const SHOWN = '11111111-1111-4111-8111-111111111111';
  const HIDDEN = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    reportRows = [];
    reportFailure = null;
    vi.mocked(getBlockedUserIds).mockReset().mockResolvedValue(['blocked-id']);
    commentRows = [
      { ...row({ id: SHOWN }), bannedAt: null },
      { ...row({ id: HIDDEN, userId: 'blocked-id' }), bannedAt: null },
    ];
  });

  it('is true only for a comment the list would send the viewer', async () => {
    expect(await isMobileTopicCommentShown(VIEWER, TOPIC, SHOWN)).toBe(true);
    expect(await isMobileTopicCommentShown(VIEWER, TOPIC, HIDDEN)).toBe(false);
    expect(await isMobileTopicCommentShown(VIEWER, TOPIC, 'not-a-uuid')).toBe(false);
  });
});
