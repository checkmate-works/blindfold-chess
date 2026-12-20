import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { assertNotBlocked } from '@/lib/moderation/__mocks__/block';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';
import { createNotification } from '@/lib/notifications/__mocks__/notification';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

const insertGameComment = vi.fn();
const editGameComment = vi.fn();
const getGameCommentAuthorId = vi.fn();
const getGameCommentParent = vi.fn();
const getGameCommentTarget = vi.fn();
const softDeleteGameComment = vi.fn();
vi.mock('@/lib/db/game-comments', () => ({
  GAME_COMMENT_LIKE_TARGET: 'game_comment',
  editGameComment: (...args: unknown[]) => editGameComment(...args),
  getGameCommentAuthorId: (...args: unknown[]) => getGameCommentAuthorId(...args),
  getGameCommentParent: (...args: unknown[]) => getGameCommentParent(...args),
  getGameCommentTarget: (...args: unknown[]) => getGameCommentTarget(...args),
  insertGameComment: (...args: unknown[]) => insertGameComment(...args),
  softDeleteGameComment: (...args: unknown[]) => softDeleteGameComment(...args),
}));

const getPublicGameAuthorId = vi.fn();
vi.mock('@/lib/db/games-read', () => ({
  getPublicGameAuthorId: (...args: unknown[]) => getPublicGameAuthorId(...args),
}));

const toggleEntityLikeForUser = vi.fn();
vi.mock('@/lib/db/like-actions', () => ({
  toggleEntityLikeForUser: (...args: unknown[]) => toggleEntityLikeForUser(...args),
}));

const getLikeMeta = vi.fn();
vi.mock('@/lib/db/like-queries', () => ({
  getLikeMeta: (...args: unknown[]) => getLikeMeta(...args),
}));

// The thread walk reads `parent_id` one row at a time; each `limit()` answers
// the next row queued here.
const parentRows: { parentId: string | null }[][] = [];
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => parentRows.shift() ?? [] }) }),
    }),
  },
}));

vi.mock('@/lib/legal/terms-acceptance');
vi.mock('@/lib/moderation/block');
vi.mock('@/lib/notifications/notification');

const {
  addGameCommentForUser,
  deleteGameCommentForUser,
  editGameCommentForUser,
  gameCommentWriteErrorStatus,
  getGameCommentThreadId,
  setGameCommentLikeForUser,
} = await import('./game-comment-writes');

const WRITER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PARENT_AUTHOR = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const GAME_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const OTHER_GAME_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const COMMENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PARENT_ID = '11111111-1111-4111-8111-111111111111';
const CREATED = new Date('2026-12-20T00:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  parentRows.length = 0;
  getPublicGameAuthorId.mockResolvedValue(OWNER);
  insertGameComment.mockResolvedValue({ id: COMMENT_ID, createdAt: CREATED, updatedAt: CREATED });
  editGameComment.mockResolvedValue({ updatedAt: CREATED });
  getGameCommentAuthorId.mockResolvedValue(WRITER);
});

describe('addGameCommentForUser', () => {
  it('stores a top-level comment on its ply and notifies the game owner', async () => {
    const result = await addGameCommentForUser(WRITER, { gameId: GAME_ID, ply: 4, body: ' hi ' });

    expect(result).toEqual({
      ok: true,
      comment: {
        id: COMMENT_ID,
        gameId: GAME_ID,
        ply: 4,
        parentId: null,
        body: 'hi',
        createdAt: CREATED,
        updatedAt: CREATED,
      },
    });
    expect(assertNotBlocked).toHaveBeenCalledWith(WRITER, OWNER);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER, type: 'new_comment_on_topic', targetId: COMMENT_ID })
    );
  });

  it("gives a reply its parent's ply, whatever ply the request sent", async () => {
    getGameCommentParent.mockResolvedValue({ gameId: GAME_ID, ply: 7, authorId: PARENT_AUTHOR });

    const result = await addGameCommentForUser(WRITER, {
      gameId: GAME_ID,
      ply: 2,
      parentId: PARENT_ID,
      body: 'reply',
    });

    expect(result).toMatchObject({ ok: true, comment: { ply: 7, parentId: PARENT_ID } });
    expect(insertGameComment).toHaveBeenCalledWith(expect.objectContaining({ ply: 7 }));
    expect(assertNotBlocked).toHaveBeenCalledWith(WRITER, PARENT_AUTHOR);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: PARENT_AUTHOR, type: 'reply' })
    );
  });

  it('refuses a reply to a comment on another game as not_found', async () => {
    getGameCommentParent.mockResolvedValue({
      gameId: OTHER_GAME_ID,
      ply: 1,
      authorId: PARENT_AUTHOR,
    });

    expect(
      await addGameCommentForUser(WRITER, { gameId: GAME_ID, parentId: PARENT_ID, body: 'x' })
    ).toEqual({ ok: false, error: 'not_found' });
    expect(insertGameComment).not.toHaveBeenCalled();
  });

  it('refuses a reply to a deleted or missing comment as not_found', async () => {
    getGameCommentParent.mockResolvedValue(undefined);

    expect(
      await addGameCommentForUser(WRITER, { gameId: GAME_ID, parentId: PARENT_ID, body: 'x' })
    ).toEqual({ ok: false, error: 'not_found' });
  });

  it('refuses a comment across a block and stores nothing', async () => {
    assertNotBlocked.mockResolvedValueOnce({ error: MODERATION_BLOCKED_ERROR });

    expect(await addGameCommentForUser(WRITER, { gameId: GAME_ID, ply: null, body: 'x' })).toEqual({
      ok: false,
      error: MODERATION_BLOCKED_ERROR,
    });
    expect(insertGameComment).not.toHaveBeenCalled();
  });

  it('refuses a member without the current terms before any lookup', async () => {
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });

    expect(await addGameCommentForUser(WRITER, { gameId: GAME_ID, ply: null, body: 'x' })).toEqual({
      ok: false,
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(getPublicGameAuthorId).not.toHaveBeenCalled();
  });

  it.each([
    ['a game id that is not a UUID', { gameId: 'nope', ply: null, body: 'x' }],
    ['a negative ply', { gameId: GAME_ID, ply: -1, body: 'x' }],
    ['a ply that is not a number', { gameId: GAME_ID, ply: '3', body: 'x' }],
    ['a parent id that is not a UUID', { gameId: GAME_ID, parentId: 'nope', body: 'x' }],
  ])('refuses %s as invalid_input', async (_label, input) => {
    expect(await addGameCommentForUser(WRITER, input)).toEqual({
      ok: false,
      error: 'invalid_input',
    });
  });

  it('notifies nobody of a comment on their own game', async () => {
    getPublicGameAuthorId.mockResolvedValue(WRITER);

    await addGameCommentForUser(WRITER, { gameId: GAME_ID, ply: null, body: 'note to self' });
    expect(createNotification).not.toHaveBeenCalled();
  });
});

describe('editGameCommentForUser', () => {
  it("refuses someone else's comment as forbidden", async () => {
    getGameCommentAuthorId.mockResolvedValue(OWNER);

    expect(await editGameCommentForUser(WRITER, COMMENT_ID, 'x')).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(editGameComment).not.toHaveBeenCalled();
  });

  it('refuses a comment on another game than the one named as not_found', async () => {
    getGameCommentTarget.mockResolvedValue({ authorId: WRITER, gameId: OTHER_GAME_ID });

    expect(await editGameCommentForUser(WRITER, COMMENT_ID, 'x', { gameId: GAME_ID })).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(editGameComment).not.toHaveBeenCalled();
  });

  it('refuses a blocked word with its own code', async () => {
    expect(await editGameCommentForUser(WRITER, COMMENT_ID, 'you retard')).toEqual({
      ok: false,
      error: OBJECTIONABLE_CONTENT_ERROR,
    });
  });

  it('stores the trimmed body of the scoped comment', async () => {
    getGameCommentTarget.mockResolvedValue({ authorId: WRITER, gameId: GAME_ID });

    expect(await editGameCommentForUser(WRITER, COMMENT_ID, ' new ', { gameId: GAME_ID })).toEqual({
      ok: true,
      updatedAt: CREATED,
    });
    expect(editGameComment).toHaveBeenCalledWith(COMMENT_ID, 'new');
  });
});

describe('deleteGameCommentForUser', () => {
  it('soft-deletes the author’s own comment without asking for the terms', async () => {
    requireCurrentTermsAcceptance.mockResolvedValue({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });

    expect(await deleteGameCommentForUser(WRITER, COMMENT_ID)).toEqual({ ok: true });
    expect(softDeleteGameComment).toHaveBeenCalledWith(COMMENT_ID);
    requireCurrentTermsAcceptance.mockResolvedValue(null);
  });

  it("refuses someone else's comment as forbidden", async () => {
    getGameCommentAuthorId.mockResolvedValue(OWNER);

    expect(await deleteGameCommentForUser(WRITER, COMMENT_ID)).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(softDeleteGameComment).not.toHaveBeenCalled();
  });
});

describe('setGameCommentLikeForUser', () => {
  beforeEach(() => {
    getGameCommentTarget.mockResolvedValue({ authorId: OWNER, gameId: GAME_ID });
    getLikeMeta.mockResolvedValue({ likedByMe: false, likeCount: 2 });
    toggleEntityLikeForUser.mockResolvedValue({ liked: true, likeCount: 3 });
  });

  it('likes a live comment on a public game, refusing a vanished target', async () => {
    expect(await setGameCommentLikeForUser(WRITER, GAME_ID, COMMENT_ID, true)).toEqual({
      liked: true,
      likeCount: 3,
    });
    expect(toggleEntityLikeForUser).toHaveBeenCalledWith(
      WRITER,
      expect.objectContaining({
        id: COMMENT_ID,
        targetType: 'game_comment',
        missingTarget: 'reject',
      })
    );
  });

  it('changes nothing when the like is already in the state asked for', async () => {
    expect(await setGameCommentLikeForUser(WRITER, GAME_ID, COMMENT_ID, false)).toEqual({
      liked: false,
      likeCount: 2,
    });
    expect(toggleEntityLikeForUser).not.toHaveBeenCalled();
  });

  it.each([
    ['a deleted comment', () => getGameCommentTarget.mockResolvedValue(null)],
    [
      'a comment on another game',
      () => getGameCommentTarget.mockResolvedValue({ authorId: OWNER, gameId: OTHER_GAME_ID }),
    ],
    [
      'a comment on a game no longer public',
      () => getPublicGameAuthorId.mockResolvedValue(undefined),
    ],
  ])('answers notFound for %s and records nothing', async (_label, arrange) => {
    arrange();

    expect(await setGameCommentLikeForUser(WRITER, GAME_ID, COMMENT_ID, true)).toEqual({
      error: 'notFound',
    });
    expect(toggleEntityLikeForUser).not.toHaveBeenCalled();
  });
});

describe('getGameCommentThreadId', () => {
  it('walks up to the top-level comment', async () => {
    parentRows.push([{ parentId: COMMENT_ID }], [{ parentId: null }]);

    expect(await getGameCommentThreadId(PARENT_ID)).toBe(COMMENT_ID);
  });

  it('answers the parent itself when it is top-level', async () => {
    parentRows.push([{ parentId: null }]);

    expect(await getGameCommentThreadId(PARENT_ID)).toBe(PARENT_ID);
  });
});

describe('gameCommentWriteErrorStatus', () => {
  it.each([
    ['not_found', { error: 'notFound', status: 404 }],
    ['forbidden', { error: 'notFound', status: 404 }],
    [TERMS_ACCEPTANCE_REQUIRED_ERROR, { error: TERMS_ACCEPTANCE_REQUIRED_ERROR, status: 403 }],
    [MODERATION_BLOCKED_ERROR, { error: MODERATION_BLOCKED_ERROR, status: 403 }],
    [OBJECTIONABLE_CONTENT_ERROR, { error: OBJECTIONABLE_CONTENT_ERROR, status: 422 }],
    ['invalid_body', { error: 'invalid_body', status: 422 }],
  ])('answers %s as %o', (error, expected) => {
    expect(gameCommentWriteErrorStatus(error)).toEqual(expected);
  });
});
