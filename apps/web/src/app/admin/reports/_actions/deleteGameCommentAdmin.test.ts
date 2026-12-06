import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteGameCommentAdmin } from './deleteGameCommentAdmin';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  selectFromWhere: vi.fn(),
  updateWhere: vi.fn(),
  insertValues: vi.fn(),
  transaction: vi.fn(),
  softDeleteGameComment: vi.fn(),
  logModerationAction: vi.fn(),
}));

vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/security/client-ip');
vi.mock('@/lib/db', async () => {
  const { adminModerationDbMock } =
    await import('@/lib/db/__test-support__/admin-moderation-db-mock');
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return {
    ...adminModerationDbMock(() => mocks),
    gameComments: (await actualDbSchema()).gameComments,
  };
});
vi.mock('@/lib/db/game-comments', () => ({
  softDeleteGameComment: mocks.softDeleteGameComment,
}));
vi.mock('@/lib/moderation/audit', () => ({ logModerationAction: mocks.logModerationAction }));

const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000b1';
const COMMENT_ID = '00000000-0000-4000-8000-0000000000c1';
const GAME_ID = '00000000-0000-4000-8000-0000000000d1';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: ADMIN_ID });
});

describe('deleteGameCommentAdmin', () => {
  it('soft-deletes the comment and logs delete_game_comment with its body in one transaction', async () => {
    mocks.selectFromWhere.mockReturnValue([
      { gameId: GAME_ID, ply: 12, authorId: AUTHOR_ID, body: 'offensive text' },
    ]);

    const result = await deleteGameCommentAdmin(COMMENT_ID, '  Harassment  ');

    expect(result).toEqual({ success: true });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.softDeleteGameComment).toHaveBeenCalledWith(COMMENT_ID, expect.anything());
    expect(mocks.logModerationAction).toHaveBeenCalledWith(expect.anything(), {
      actorId: ADMIN_ID,
      action: 'delete_game_comment',
      targetType: 'game_comment',
      targetId: COMMENT_ID,
      reason: 'Harassment',
      metadata: { body: 'offensive text', gameId: GAME_ID, ply: 12, authorId: AUTHOR_ID },
      ipAddress: expect.anything(),
    });
  });

  it('answers commentNotFound for a missing or already-deleted comment, writing nothing', async () => {
    mocks.selectFromWhere.mockReturnValue([]);

    expect(await deleteGameCommentAdmin(COMMENT_ID, 'Spam')).toEqual({
      error: 'commentNotFound',
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('requires a reason', async () => {
    expect(await deleteGameCommentAdmin(COMMENT_ID, ' ')).toEqual({ error: 'reasonRequired' });
    expect(mocks.selectFromWhere).not.toHaveBeenCalled();
  });

  it('returns unauthorized for a non-admin', async () => {
    mocks.requireAdmin.mockResolvedValue({ error: 'unauthorized' });

    expect(await deleteGameCommentAdmin(COMMENT_ID, 'Spam')).toEqual({ error: 'unauthorized' });
    expect(mocks.selectFromWhere).not.toHaveBeenCalled();
  });
});
