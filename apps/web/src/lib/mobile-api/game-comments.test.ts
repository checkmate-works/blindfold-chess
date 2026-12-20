import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import type { GameCommentRow } from './game-comments';

/** What the comment query was asked: its rendered WHERE, ORDER BY and LIMIT. */
type Captured = { where?: string; params?: unknown[]; orderBy?: string; limit?: number };
let commentQuery: Captured = {};
let commentRows: Record<string, unknown>[] = [];

function render(query: SQL): { sql: string; params: unknown[] } {
  const rendered = new PgDialect().sqlToQuery(query);
  return { sql: rendered.sql.replace(/\s+/g, ' '), params: rendered.params };
}

/** A Drizzle-shaped select chain that records the clauses and resolves to canned rows. */
function selectChain() {
  const chain = {
    from: () => chain,
    leftJoin: () => chain,
    where: (condition: SQL) => {
      const { sql, params } = render(condition);
      commentQuery.where = sql;
      commentQuery.params = params;
      return chain;
    },
    orderBy: (...columns: SQL[]) => {
      commentQuery.orderBy = columns.map((column) => render(column as SQL).sql).join(', ');
      return chain;
    },
    limit: (n: number) => {
      commentQuery.limit = n;
      return chain;
    },
    then: (onFulfilled: (rows: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(commentRows).then(onFulfilled, onRejected),
  };
  return chain;
}

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: { select: () => selectChain() },
}));
vi.mock('@/lib/moderation/block');

const isMobileSharedGameShown = vi.fn();
vi.mock('./shared-games', () => ({
  isMobileSharedGameShown: (...args: unknown[]) => isMobileSharedGameShown(...args),
}));

const getLikeMetaMap = vi.fn();
vi.mock('@/lib/db/like-queries', () => ({
  getLikeMetaMap: (...args: unknown[]) => getLikeMetaMap(...args),
}));

const { getBlockedUserIds } = await import('@/lib/moderation/block');
const {
  MOBILE_GAME_COMMENTS_MAX_ROWS,
  gameCommentShownOnItsOwnSql,
  isMobileGameCommentShown,
  loadMobileGameComments,
  shownGameCommentsInOrder,
  toMobileGameComment,
} = await import('./game-comments');

const VIEWER = '11111111-1111-4111-8111-111111111111';
const AUTHOR = '22222222-2222-4222-8222-222222222222';
const BLOCKED = '33333333-3333-4333-8333-333333333333';
const GAME = '44444444-4444-4444-8444-444444444444';
const COMMENT = '55555555-5555-4555-8555-555555555555';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute));

function row(overrides: Partial<GameCommentRow> = {}): GameCommentRow {
  return {
    id: 'c1',
    authorId: AUTHOR,
    parentId: null,
    ply: 4,
    body: 'Nice move',
    createdAt: at(0),
    updatedAt: at(0),
    username: 'author',
    displayName: 'The Author',
    checkedAvatarUrl: 'https://storage.test/checked.webp',
    banned: false,
    textPassed: true,
    reportedByViewer: false,
    ...overrides,
  };
}

const shownIds = (rows: GameCommentRow[], blockedIds: string[] = []) =>
  shownGameCommentsInOrder(rows, VIEWER, blockedIds).map(({ row: shown }) => shown.id);

describe('shownGameCommentsInOrder', () => {
  it("sends another member's checked comment by a nameable, unblocked author", () => {
    expect(shownIds([row()])).toEqual(['c1']);
  });

  describe("does not send another member's comment", () => {
    it('(a) whose current text has not passed the check', () => {
      expect(shownIds([row({ textPassed: false })])).toEqual([]);
    });

    it.each([
      ['a deleted account', row({ authorId: null, username: null, displayName: null })],
      ['a private or deleted profile', row({ username: null, displayName: null })],
      ['a suspended author', row({ banned: true })],
    ])('(b) by %s', (_label, comment) => {
      expect(shownIds([comment])).toEqual([]);
    });

    it('(c) whose author is in a block relationship with the viewer', () => {
      expect(shownIds([row({ authorId: BLOCKED })], [BLOCKED])).toEqual([]);
    });

    it('(d) that the viewer has an open report on', () => {
      expect(shownIds([row({ reportedByViewer: true })])).toEqual([]);
    });

    it('(e) under a parent that is not sent, nor anything under it', () => {
      const rows = [
        row({ id: 'top', banned: true }),
        row({ id: 'reply', parentId: 'top', createdAt: at(1) }),
        row({ id: 'nested', parentId: 'reply', createdAt: at(2) }),
      ];

      expect(shownIds(rows)).toEqual([]);
    });

    it('(e) under a parent that is not among the rows read (deleted, or past the limit)', () => {
      expect(shownIds([row({ id: 'reply', parentId: 'gone' })])).toEqual([]);
    });
  });

  it("sends the viewer's own comment before its check, and their reply under a shown comment", () => {
    const rows = [
      row({ id: 'top' }),
      row({
        id: 'own',
        parentId: 'top',
        authorId: VIEWER,
        username: null,
        textPassed: false,
        createdAt: at(1),
      }),
    ];

    expect(shownIds(rows)).toEqual(['top', 'own']);
  });

  it("does not send the viewer's own comment under a hidden one", () => {
    const rows = [
      row({ id: 'top', textPassed: false }),
      row({ id: 'own', parentId: 'top', authorId: VIEWER, createdAt: at(1) }),
    ];

    expect(shownIds(rows)).toEqual([]);
  });

  it('drops the subtree under a hidden reply but keeps its siblings', () => {
    const rows = [
      row({ id: 'top' }),
      row({ id: 'hidden', parentId: 'top', createdAt: at(1), reportedByViewer: true }),
      row({ id: 'under', parentId: 'hidden', createdAt: at(2) }),
      row({ id: 'sibling', parentId: 'top', createdAt: at(3) }),
    ];

    expect(shownIds(rows)).toEqual(['top', 'sibling']);
  });

  it('files every reply under the top-level comment of its thread, threads and replies oldest first', () => {
    const rows = [
      row({ id: 'b-reply', parentId: 'b', createdAt: at(5) }),
      row({ id: 'a-nested', parentId: 'a-reply', createdAt: at(4) }),
      row({ id: 'a-reply', parentId: 'a', createdAt: at(3) }),
      row({ id: 'b', createdAt: at(2) }),
      row({ id: 'a', createdAt: at(1) }),
    ];

    const shown = shownGameCommentsInOrder(rows, VIEWER, []);

    expect(shown.map(({ row: comment, threadId }) => [comment.id, threadId])).toEqual([
      ['a', null],
      ['a-reply', 'a'],
      ['a-nested', 'a'],
      ['b', null],
      ['b-reply', 'b'],
    ]);
  });

  it('drops a parent chain that loops back on itself', () => {
    const rows = [
      row({ id: 'x', parentId: 'y' }),
      row({ id: 'y', parentId: 'x', createdAt: at(1) }),
    ];

    expect(shownIds(rows)).toEqual([]);
  });
});

describe('toMobileGameComment', () => {
  it("names another member's comment by id, the two names and the checked avatar only", () => {
    const extra = { ...row({ id: 'r1', parentId: 'c1' }), avatarUrl: 'https://cdn.test/raw.webp' };

    expect(
      toMobileGameComment({ row: extra, threadId: 'c1' }, VIEWER, { likeCount: 3, likedByMe: true })
    ).toEqual({
      id: 'r1',
      ply: 4,
      parentId: 'c1',
      threadId: 'c1',
      body: 'Nice move',
      createdAt: at(0).toISOString(),
      edited: false,
      likeCount: 3,
      liked: true,
      author: {
        userId: AUTHOR,
        username: 'author',
        displayName: 'The Author',
        avatarUrl: 'https://storage.test/checked.webp',
      },
      self: false,
      checked: true,
    });
  });

  it("marks the viewer's own comment as self, unnamed, with the check's real verdict", () => {
    const own = row({ authorId: VIEWER, textPassed: false, createdAt: at(0), updatedAt: at(3) });

    expect(toMobileGameComment({ row: own, threadId: null }, VIEWER, undefined)).toMatchObject({
      self: true,
      author: null,
      checked: false,
      edited: true,
      likeCount: 0,
      liked: false,
    });
  });
});

describe('gameCommentShownOnItsOwnSql', () => {
  it("requires a live comment, the viewer's own or passed and by a named, unsuspended author", () => {
    const { sql, params } = render(gameCommentShownOnItsOwnSql(VIEWER, []));

    expect(sql).toContain('"game_comments"."deleted_at" is null');
    expect(sql).toContain('"game_comments"."author_id" = $');
    expect(sql).toContain(`"game_comments"."content_check_verdict" = 'passed'`);
    expect(sql).toContain(
      `"game_comments"."content_check_hash" = encode(sha256(convert_to("game_comments"."body", 'UTF8')), 'hex')`
    );
    expect(sql).toContain('"profiles"."username" is not null');
    expect(sql).toContain('"profiles"."banned_at" is null');
    expect(sql).toMatch(/not exists \(select 1 from "content_reports" where/);
    expect(params).toEqual(expect.arrayContaining([VIEWER, 'open', 'game_comment']));
    expect(sql).not.toContain('not in');
  });

  it("leaves out the viewer's blocked counterparties when there are any", () => {
    const { sql, params } = render(gameCommentShownOnItsOwnSql(VIEWER, [BLOCKED]));

    expect(sql).toContain('"game_comments"."author_id" not in ($');
    expect(params).toContain(BLOCKED);
  });
});

describe('loadMobileGameComments', () => {
  beforeEach(() => {
    commentQuery = {};
    commentRows = [];
    vi.mocked(getBlockedUserIds).mockReset().mockResolvedValue([BLOCKED]);
    isMobileSharedGameShown.mockReset().mockResolvedValue(true);
    getLikeMetaMap.mockReset().mockResolvedValue(new Map());
  });

  it("reads the game's comments the viewer may see on their own, oldest first, up to the limit", async () => {
    await loadMobileGameComments(VIEWER, GAME);

    expect(commentQuery.where).toContain('"game_comments"."game_id" = $');
    expect(commentQuery.where).toContain('"game_comments"."author_id" not in ($');
    expect(commentQuery.params).toEqual(expect.arrayContaining([GAME, BLOCKED]));
    expect(commentQuery.orderBy).toContain('"game_comments"."created_at" asc');
    expect(commentQuery.limit).toBe(MOBILE_GAME_COMMENTS_MAX_ROWS);
    expect(MOBILE_GAME_COMMENTS_MAX_ROWS).toBe(500);
  });

  it('answers undefined when (f) the game may not be shown to the viewer', async () => {
    isMobileSharedGameShown.mockResolvedValue(false);
    commentRows = [{ ...row(), bannedAt: null }];

    expect(await loadMobileGameComments(VIEWER, GAME)).toBeUndefined();
    expect(isMobileSharedGameShown).toHaveBeenCalledWith(VIEWER, GAME, [BLOCKED]);
  });

  it('answers undefined for a game id that is not a UUID, without a query', async () => {
    expect(await loadMobileGameComments(VIEWER, 'not-a-uuid')).toBeUndefined();
    expect(commentQuery.where).toBeUndefined();
  });

  it('applies the rules again to the rows read and adds their likes', async () => {
    commentRows = [
      { ...row({ id: COMMENT }), bannedAt: null },
      { ...row({ id: 'blocked', authorId: BLOCKED }), bannedAt: null },
      { ...row({ id: 'suspended' }), bannedAt: at(0) },
      { ...row({ id: 'unchecked' }), textPassed: null, bannedAt: null },
    ];
    getLikeMetaMap.mockResolvedValue(new Map([[COMMENT, { likeCount: 2, likedByMe: true }]]));

    const result = await loadMobileGameComments(VIEWER, GAME);

    expect(result?.comments.map((comment) => [comment.id, comment.likeCount])).toEqual([
      [COMMENT, 2],
    ]);
    expect(getLikeMetaMap).toHaveBeenCalledWith('game_comment', [COMMENT], VIEWER);
  });

  it("throws rather than answer when the viewer's blocks cannot be read", async () => {
    vi.mocked(getBlockedUserIds).mockRejectedValue(new Error('blocks failed'));

    await expect(loadMobileGameComments(VIEWER, GAME)).rejects.toThrow('blocks failed');
  });
});

describe('isMobileGameCommentShown', () => {
  beforeEach(() => {
    commentQuery = {};
    commentRows = [];
    vi.mocked(getBlockedUserIds).mockReset().mockResolvedValue([]);
    isMobileSharedGameShown.mockReset().mockResolvedValue(true);
  });

  it('is true for a comment the list would send', async () => {
    commentRows = [{ ...row({ id: COMMENT }), bannedAt: null }];

    expect(await isMobileGameCommentShown(VIEWER, GAME, COMMENT)).toBe(true);
  });

  it('is false for a reply whose parent the list would not send', async () => {
    commentRows = [{ ...row({ id: COMMENT, parentId: 'gone' }), bannedAt: null }];

    expect(await isMobileGameCommentShown(VIEWER, GAME, COMMENT)).toBe(false);
  });

  it('is false on a game the viewer may not be shown', async () => {
    commentRows = [{ ...row({ id: COMMENT }), bannedAt: null }];
    isMobileSharedGameShown.mockResolvedValue(false);

    expect(await isMobileGameCommentShown(VIEWER, GAME, COMMENT)).toBe(false);
  });

  it('is false for a comment id that is not a UUID, without a query', async () => {
    expect(await isMobileGameCommentShown(VIEWER, GAME, 'nope')).toBe(false);
    expect(commentQuery.where).toBeUndefined();
  });
});
