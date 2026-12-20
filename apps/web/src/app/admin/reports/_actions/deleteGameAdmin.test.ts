import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteGameAdmin } from './deleteGameAdmin';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  selectFromWhere: vi.fn(),
  updateWhere: vi.fn(),
  insertValues: vi.fn(),
  transaction: vi.fn(),
  softDeleteSharedGame: vi.fn(),
  logModerationAction: vi.fn(),
  order: [] as string[],
}));

vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/security/client-ip');
vi.mock('@/lib/db', async () => {
  const { adminModerationDbMock } =
    await import('@/lib/db/__test-support__/admin-moderation-db-mock');
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return {
    ...adminModerationDbMock(() => mocks),
    games: (await actualDbSchema()).games,
  };
});
vi.mock('@/lib/db/games-write', () => ({ softDeleteSharedGame: mocks.softDeleteSharedGame }));
vi.mock('@/lib/moderation/audit', () => ({ logModerationAction: mocks.logModerationAction }));

const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000b1';
const GAME_ID = '00000000-0000-4000-8000-0000000000d1';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.order = [];
  mocks.requireAdmin.mockResolvedValue({ userId: ADMIN_ID });
  mocks.logModerationAction.mockImplementation(async () => {
    mocks.order.push('audit');
  });
  mocks.softDeleteSharedGame.mockImplementation(async () => {
    mocks.order.push('delete');
  });
});

describe('deleteGameAdmin', () => {
  it("takes the game down with the author's own soft delete and logs delete_game with its title and description", async () => {
    mocks.selectFromWhere.mockReturnValue([
      { authorId: AUTHOR_ID, title: 'offensive title', description: 'and more', status: 'public' },
    ]);

    const result = await deleteGameAdmin(GAME_ID, '  Harassment  ');

    expect(result).toEqual({ success: true });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.softDeleteSharedGame).toHaveBeenCalledWith(GAME_ID);
    expect(mocks.logModerationAction).toHaveBeenCalledWith(expect.anything(), {
      actorId: ADMIN_ID,
      action: 'delete_game',
      targetType: 'game',
      targetId: GAME_ID,
      reason: 'Harassment',
      metadata: {
        title: 'offensive title',
        description: 'and more',
        status: 'public',
        authorId: AUTHOR_ID,
      },
      ipAddress: expect.anything(),
    });
    // Inside the transaction that holds the audit row, so a failed delete rolls it back.
    expect(mocks.order).toEqual(['audit', 'delete']);
  });

  it('lets a failed delete fail the call, so the audit row is not committed', async () => {
    mocks.selectFromWhere.mockReturnValue([
      { authorId: null, title: 't', description: null, status: 'public' },
    ]);
    mocks.softDeleteSharedGame.mockRejectedValue(new Error('db down'));

    await expect(deleteGameAdmin(GAME_ID, 'Spam')).rejects.toThrow('db down');
  });

  it('answers removalFailed for a missing or already-deleted game, writing nothing', async () => {
    mocks.selectFromWhere.mockReturnValue([]);

    expect(await deleteGameAdmin(GAME_ID, 'Spam')).toEqual({ error: 'removalFailed' });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.softDeleteSharedGame).not.toHaveBeenCalled();
  });

  it('requires a reason', async () => {
    expect(await deleteGameAdmin(GAME_ID, ' ')).toEqual({ error: 'reasonRequired' });
    expect(mocks.selectFromWhere).not.toHaveBeenCalled();
  });

  it('returns unauthorized for a non-admin', async () => {
    mocks.requireAdmin.mockResolvedValue({ error: 'unauthorized' });

    expect(await deleteGameAdmin(GAME_ID, 'Spam')).toEqual({ error: 'unauthorized' });
    expect(mocks.selectFromWhere).not.toHaveBeenCalled();
  });
});
