import { PgDialect, QueryBuilder } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';

import {
  type MobileNotificationRow,
  appNotifications,
  parseNotificationGroups,
  toMobileNotification,
} from './notifications';

vi.mock('server-only', () => ({}));
// A query builder with no connection: enough to build the subqueries the
// predicates embed, and to render them.
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  ...(await vi.importActual('@/lib/db/profile-select')),
  db: { select: (fields: never) => new QueryBuilder().select(fields) },
}));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn() }));
vi.mock('@/lib/openings/detect-game-opening', () => ({ detectGameOpening: vi.fn() }));
vi.mock('@/lib/moderation/block', () => ({ getBlockedUserIds: vi.fn() }));
vi.mock('./announcements', () => ({ getMobileAnnouncementTitles: vi.fn() }));

describe('parseNotificationGroups', () => {
  it.each([
    [null, ['announcement']],
    ['', ['announcement']],
    ['nonsense', ['announcement']],
    ['member', ['member']],
    ['announcement,member', ['announcement', 'member']],
    ['announcement,member,game', ['announcement', 'member', 'game']],
    ['game', ['game']],
    ['member,game,topic', ['member', 'game', 'topic']],
    ['member,chunk', ['member', 'chunk']],
    ['member,problem', ['member', 'problem']],
    [' member , announcement ,later', ['announcement', 'member']],
  ])('reads %j as %j', (param, groups) => {
    expect(parseNotificationGroups(param)).toEqual(groups);
  });
});

describe('toMobileNotification', () => {
  const row: MobileNotificationRow = {
    id: 'n-1',
    type: 'follow',
    targetType: 'user',
    metadata: {},
    createdAt: new Date('2026-12-01T00:00:00Z'),
    isRead: false,
    announcementSlug: null,
    announcementTitle: null,
    postThreadRootId: null,
    actorId: 'u-2',
    actorUsername: 'bob',
    actorDisplayName: null,
    actorAvatarUrl: null,
    targetId: null,
    commentGameId: null,
    commentPly: null,
    chunkSlug: null,
    chunkTitle: null,
    problemId: null,
    problemTitle: null,
    problemType: null,
  };
  const titles = new Map([['notice', 'Notice']]);

  it('sends only the fields of its kind', () => {
    expect(toMobileNotification({ ...row, metadata: { secret: 'x' } }, titles)).toEqual({
      id: 'n-1',
      kind: 'follow',
      actor: { userId: 'u-2', username: 'bob', displayName: null, avatarUrl: null },
      createdAt: '2026-12-01T00:00:00.000Z',
      read: false,
    });
  });

  it('titles a comment row with its announcement in the reader locale', () => {
    expect(
      toMobileNotification(
        {
          ...row,
          type: 'reply',
          targetType: 'topic_post',
          metadata: { topicType: 'announcement', topicKey: 'notice', postId: 'p-1' },
        },
        titles
      )
    ).toMatchObject({ kind: 'commentReply', slug: 'notice', title: 'Notice' });
  });

  it.each([
    ['the reply, not the comment it is under', 'reply', { replyId: 'r-1' }, 'r-1'],
    ['the liked comment', 'like', {}, 'p-1'],
    ['no comment when a reply row does not say which', 'reply', {}, undefined],
  ])('names %s', (_what, type, extra, commentId) => {
    const sent = toMobileNotification(
      {
        ...row,
        type,
        targetType: 'topic_post',
        targetId: 'p-1',
        metadata: { topicType: 'announcement', topicKey: 'notice', postId: 'p-1', ...extra },
      },
      titles
    );
    expect(sent).toBeDefined();
    expect(sent).toHaveProperty('slug', 'notice');
    expect(sent && 'commentId' in sent ? sent.commentId : undefined).toBe(commentId);
  });

  it('drops a member row without a nameable actor, or of a kind the app cannot open', () => {
    expect(toMobileNotification({ ...row, actorUsername: null }, titles)).toBeUndefined();
    expect(toMobileNotification({ ...row, type: 'puzzle_forked' }, titles)).toBeUndefined();
    expect(
      toMobileNotification(
        { ...row, type: 'like', targetType: 'challenge_rank_update', metadata: {} },
        titles
      )
    ).toBeUndefined();
  });
});

describe('toMobileNotification under a square or an opening', () => {
  const base: MobileNotificationRow = {
    id: 'n-3',
    type: 'like',
    targetType: 'topic_post',
    metadata: {
      topicType: 'opening',
      topicKey: 'sicilian-defense',
      postId: 'liked-reply',
      replyId: 'new-reply',
    },
    createdAt: new Date('2026-12-01T00:00:00Z'),
    isRead: false,
    announcementSlug: null,
    announcementTitle: null,
    targetId: 'liked-reply',
    commentGameId: null,
    commentPly: null,
    postThreadRootId: 'thread-top',
    chunkSlug: null,
    chunkTitle: null,
    problemId: null,
    problemTitle: null,
    problemType: null,
    actorId: 'u-2',
    actorUsername: 'bob',
    actorDisplayName: 'Bob',
    actorAvatarUrl: null,
  };

  it.each([
    ['like', 'postLike', { commentId: 'liked-reply' }],
    ['reply', 'postReply', { commentId: 'new-reply' }],
    ['new_comment_on_topic', 'postComment', { commentId: 'new-reply' }],
    ['new_post', 'followedPost', {}],
  ])('reads %s as %s, opening the top of the thread on its reply', (type, kind, comment) => {
    expect(toMobileNotification({ ...base, type }, new Map())).toEqual({
      id: 'n-3',
      createdAt: '2026-12-01T00:00:00.000Z',
      read: false,
      kind,
      actor: { userId: 'u-2', username: 'bob', displayName: 'Bob', avatarUrl: null },
      topicKind: 'openings',
      topicKey: 'sicilian-defense',
      postId: 'thread-top',
      ...comment,
    });
  });

  it('names no reply for a like on the post at the top', () => {
    expect(toMobileNotification({ ...base, targetId: 'thread-top' }, new Map())).not.toHaveProperty(
      'commentId'
    );
  });

  it('sends nothing without the thread or for a topic the app has no screen of', () => {
    expect(toMobileNotification({ ...base, postThreadRootId: null }, new Map())).toBeUndefined();
    expect(
      toMobileNotification(
        { ...base, type: 'new_post', metadata: { topicType: 'chunk', topicKey: 'x' } },
        new Map()
      )
    ).toBeUndefined();
  });
});

describe('toMobileNotification on a published game', () => {
  const base: MobileNotificationRow = {
    id: 'n-2',
    type: 'reply',
    targetType: 'game_comment',
    metadata: { gameId: 'g-from-metadata' },
    createdAt: new Date('2026-12-01T00:00:00Z'),
    isRead: true,
    announcementSlug: null,
    announcementTitle: null,
    postThreadRootId: null,
    actorId: 'u-2',
    actorUsername: 'bob',
    actorDisplayName: 'Bob',
    actorAvatarUrl: null,
    targetId: 'c-1',
    commentGameId: 'g-1',
    commentPly: 7,
    chunkSlug: null,
    chunkTitle: null,
    problemId: null,
    problemTitle: null,
    problemType: null,
  };
  const none = new Map<string, string>();

  it.each([
    ['new_comment_on_topic', 'gameComment'],
    ['reply', 'gameCommentReply'],
    ['like', 'gameCommentLike'],
  ])(
    'sends a %s on a game comment as %s, with the game, the comment and its move only',
    (type, kind) => {
      expect(toMobileNotification({ ...base, type }, none)).toEqual({
        id: 'n-2',
        kind,
        actor: { userId: 'u-2', username: 'bob', displayName: 'Bob', avatarUrl: null },
        gameId: 'g-1',
        commentId: 'c-1',
        ply: 7,
        createdAt: '2026-12-01T00:00:00.000Z',
        read: true,
      });
    }
  );

  it('keeps a comment on the game as a whole at no move', () => {
    expect(toMobileNotification({ ...base, commentPly: null }, none)).toMatchObject({ ply: null });
  });

  it('sends a like on the game itself as gameLike', () => {
    expect(
      toMobileNotification(
        { ...base, type: 'like', targetType: 'game', targetId: 'g-1', commentGameId: null },
        none
      )
    ).toEqual({
      id: 'n-2',
      kind: 'gameLike',
      actor: { userId: 'u-2', username: 'bob', displayName: 'Bob', avatarUrl: null },
      gameId: 'g-1',
      createdAt: '2026-12-01T00:00:00.000Z',
      read: true,
    });
  });

  it('drops a game comment row whose comment is gone, of another type, or by an unnameable actor', () => {
    expect(toMobileNotification({ ...base, commentGameId: null }, none)).toBeUndefined();
    expect(toMobileNotification({ ...base, type: 'mention' }, none)).toBeUndefined();
    expect(toMobileNotification({ ...base, actorUsername: null }, none)).toBeUndefined();
  });
});

describe('appNotifications', () => {
  const VIEWER = '11111111-1111-4111-8111-111111111111';
  const BLOCKED = '22222222-2222-4222-8222-222222222222';
  const render = (groups: ('announcement' | 'member' | 'game')[], blockedIds: string[]) => {
    const where = appNotifications(VIEWER, groups, blockedIds);
    const query = new PgDialect().sqlToQuery(where!);
    return { sql: query.sql.replace(/\s+/g, ' '), params: query.params };
  };

  it('leaves the game kinds out unless the game group is asked for', () => {
    const { sql } = render(['announcement', 'member'], []);

    expect(sql).not.toContain('game_comments');
    expect(sql).not.toContain('"games"');
  });

  it('sends the game kinds only for a nameable actor outside any block with the viewer', () => {
    const { sql, params } = render(['game'], [BLOCKED]);

    expect(sql).toContain('"profiles"."username" is not null');
    expect(sql).toContain('"profiles"."banned_at" is null');
    expect(sql).toContain('"notifications"."actor_id" not in ($');
    expect(params).toContain(BLOCKED);
  });

  it('sends a game comment row only while the comment, its parent and the game may be shown', () => {
    const { sql, params } = render(['game'], [BLOCKED]);

    expect(params).toEqual(
      expect.arrayContaining(['new_comment_on_topic', 'reply', 'like', 'game_comment', 'game'])
    );
    expect(sql).toContain('"notified_comment"."id" = "notifications"."target_id"');
    // The comment and its parent, each on its own merits: live, checked unless
    // it is the viewer's own, by a nameable author outside the viewer's blocks.
    expect(sql).toContain('"game_comments"."id" = "notified_comment"."id"');
    expect(sql).toContain('"notified_comment"."parent_id" is null');
    expect(sql).toContain('"game_comments"."id" = "notified_comment"."parent_id"');
    expect(sql).toContain('"game_comments"."deleted_at" is null');
    expect(sql).toContain(`"game_comments"."content_check_verdict" = 'passed'`);
    expect(sql).toContain('"game_comments"."author_id" not in ($');
    // The game, by the rules of its page.
    expect(sql).toContain('"games"."id" = "notified_comment"."game_id"');
    expect(sql).toContain('"games"."deleted_at" is null');
    expect(sql).toContain(`"games"."content_check_verdict" = 'passed'`);
    expect(sql).toContain('"games"."author_id" not in ($');
  });

  it('sends a like on a game only while the game may be shown', () => {
    const { sql } = render(['game'], []);

    expect(sql).toContain('"games"."id" = "notifications"."target_id"');
  });
});

describe('toMobileNotification on a chunk', () => {
  const base: MobileNotificationRow = {
    id: 'n-3',
    type: 'like',
    targetType: 'chunk',
    metadata: { slug: 'old-slug', secret: 'x' },
    createdAt: new Date('2026-12-01T00:00:00Z'),
    isRead: false,
    announcementSlug: null,
    announcementTitle: null,
    actorId: 'u-2',
    actorUsername: 'bob',
    actorDisplayName: 'Bob',
    actorAvatarUrl: null,
    targetId: 'k-1',
    commentGameId: null,
    commentPly: null,
    postThreadRootId: null,
    chunkSlug: 'rook-battery',
    chunkTitle: 'Rook battery',
    problemId: null,
    problemTitle: null,
    problemType: null,
  };

  it.each([
    ['like', 'chunk', 'chunkLike', {}],
    ['new_comment_on_topic', 'topic_post', 'chunkComment', { commentId: 'k-1' }],
    ['like', 'topic_post', 'chunkCommentLike', { commentId: 'k-1' }],
    ['chunk_edit_request_submitted', 'chunk_edit_request', 'chunkEditRequest', {}],
    ['chunk_edit_request_accepted', 'chunk_edit_request', 'chunkEditRequestAccepted', {}],
  ])('sends a %s on a %s as %s, with the chunk as it is now', (type, targetType, kind, comment) => {
    expect(toMobileNotification({ ...base, type, targetType }, new Map())).toEqual({
      id: 'n-3',
      createdAt: '2026-12-01T00:00:00.000Z',
      read: false,
      kind,
      actor: { userId: 'u-2', username: 'bob', displayName: 'Bob', avatarUrl: null },
      slug: 'rook-battery',
      title: 'Rook battery',
      ...comment,
    });
  });

  it.each([
    ['reply', 'chunkCommentReply'],
    ['new_comment_on_topic', 'chunkComment'],
  ])('names the reply of a %s in the thread of a comment', (type, kind) => {
    expect(
      toMobileNotification(
        { ...base, type, targetType: 'topic_post', metadata: { replyId: 'r-1' } },
        new Map()
      )
    ).toMatchObject({ kind, commentId: 'r-1' });
  });

  it('sends nothing for a type the app has no chunk screen for', () => {
    expect(
      toMobileNotification(
        { ...base, type: 'chunk_edit_request_rejected', targetType: 'chunk_edit_request' },
        new Map()
      )
    ).toBeUndefined();
  });

  it('sends nothing without an actor the app may name', () => {
    expect(toMobileNotification({ ...base, actorUsername: null }, new Map())).toBeUndefined();
  });
});

describe('toMobileNotification on a problem', () => {
  const base: MobileNotificationRow = {
    id: 'n-4',
    type: 'reply',
    targetType: 'topic_post',
    metadata: { topicType: 'position_puzzle', topicKey: 'z-1', postId: 'c-1', replyId: 'c-2' },
    createdAt: new Date('2026-12-01T00:00:00Z'),
    isRead: false,
    announcementSlug: null,
    announcementTitle: null,
    actorId: 'u-2',
    actorUsername: 'bob',
    actorDisplayName: 'Bob',
    actorAvatarUrl: null,
    targetId: 'c-1',
    commentGameId: null,
    commentPly: null,
    postThreadRootId: 'c-1',
    chunkSlug: null,
    chunkTitle: null,
    problemId: 'z-1',
    problemTitle: 'Mate in two',
    problemType: 'puzzle',
  };

  it.each([
    ['new_comment_on_topic', 'topic_post', 'problemComment'],
    ['reply', 'topic_post', 'problemCommentReply'],
    ['like', 'topic_post', 'problemCommentLike'],
    ['like', 'position', 'problemLike'],
  ])('sends a %s on a %s as %s, with the problem it opens only', (type, targetType, kind) => {
    expect(toMobileNotification({ ...base, type, targetType }, new Map())).toEqual({
      id: 'n-4',
      createdAt: '2026-12-01T00:00:00.000Z',
      read: false,
      kind,
      actor: { userId: 'u-2', username: 'bob', displayName: 'Bob', avatarUrl: null },
      problemType: 'puzzle',
      problemId: 'z-1',
      title: 'Mate in two',
    });
  });

  it('tells a position-memory problem apart, and sends no other type', () => {
    expect(toMobileNotification({ ...base, problemType: 'memory' }, new Map())).toMatchObject({
      problemType: 'memoryPosition',
      problemId: 'z-1',
    });
    expect(toMobileNotification({ ...base, problemType: 'sequence' }, new Map())).toBeUndefined();
    expect(toMobileNotification({ ...base, type: 'new_post' }, new Map())).toBeUndefined();
    expect(
      toMobileNotification({ ...base, type: 'new_position', targetType: 'position' }, new Map())
    ).toBeUndefined();
  });
});
