import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resetProfileContentAdmin } from './resetProfileContentAdmin';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  selectFromWhere: vi.fn(),
  updateWhere: vi.fn(),
  insertValues: vi.fn(),
  transaction: vi.fn(),
  logModerationAction: vi.fn(),
  clearAvatar: vi.fn(),
  expireProfileCache: vi.fn(),
  expireLeaderboards: vi.fn(),
  handleAdminActionError: vi.fn(),
}));

vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/security/client-ip');
vi.mock('@/lib/db', async () => {
  const { adminModerationDbMock } =
    await import('@/lib/db/__test-support__/admin-moderation-db-mock');
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return {
    ...adminModerationDbMock(() => mocks),
    profiles: (await actualDbSchema()).profiles,
  };
});
vi.mock('@/lib/moderation/audit', () => ({ logModerationAction: mocks.logModerationAction }));
vi.mock('@/lib/users/avatar-update', () => ({ clearAvatar: mocks.clearAvatar }));
vi.mock('@/lib/cache-expire', () => ({
  expireProfileCache: mocks.expireProfileCache,
  expireLeaderboards: mocks.expireLeaderboards,
}));
vi.mock('@/lib/server-action-error', () => ({
  handleAdminActionError: (error: unknown, context: string, message: string) => {
    mocks.handleAdminActionError(error, context, message);
    return { error: message };
  },
}));

const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const USER_ID = '00000000-0000-4000-8000-0000000000b1';

const profile = {
  username: 'troll',
  displayName: 'Bad Name',
  bio: 'offensive bio',
  flair: 'flair',
  chesscomUsername: 'cc',
  lichessUsername: 'li',
  xUsername: 'x',
  instagramUsername: 'ig',
  youtubeHandle: 'yt',
  fideId: '123',
  avatarUrl: 'https://example.test/avatar.webp',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: ADMIN_ID });
  mocks.selectFromWhere.mockReturnValue([profile]);
  mocks.clearAvatar.mockResolvedValue(undefined);
});

describe('resetProfileContentAdmin', () => {
  it('clears the public fields and logs reset_profile with the values it cleared', async () => {
    const result = await resetProfileContentAdmin(USER_ID, 'Offensive bio');

    expect(result).toEqual({ success: true });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.updateWhere).toHaveBeenCalledTimes(1);
    const { username: _username, ...cleared } = profile;
    expect(mocks.logModerationAction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'reset_profile',
        targetType: 'user',
        targetId: USER_ID,
        reason: 'Offensive bio',
        metadata: cleared,
      })
    );
  });

  it('keeps the username out of the reset and expires its profile cache', async () => {
    await resetProfileContentAdmin(USER_ID, 'Offensive bio');

    const logged = mocks.logModerationAction.mock.calls[0][1];
    expect(logged.metadata).not.toHaveProperty('username');
    expect(mocks.expireProfileCache).toHaveBeenCalledWith('troll');
  });

  it('removes the avatar after the fields are reset', async () => {
    await resetProfileContentAdmin(USER_ID, 'Offensive bio');

    expect(mocks.clearAvatar).toHaveBeenCalledWith(USER_ID);
    expect(mocks.transaction.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.clearAvatar.mock.invocationCallOrder[0]
    );
  });

  it('answers avatarNotCleared and reports it when the avatar removal fails', async () => {
    mocks.clearAvatar.mockRejectedValue(new Error('storage down'));

    expect(await resetProfileContentAdmin(USER_ID, 'Offensive bio')).toEqual({
      error: 'avatarNotCleared',
    });
    expect(mocks.logModerationAction).toHaveBeenCalled();
    expect(mocks.handleAdminActionError).toHaveBeenCalled();
  });

  it('expires the leaderboards, which cache the cleared name, even when the avatar removal fails', async () => {
    mocks.clearAvatar.mockRejectedValue(new Error('storage down'));

    await resetProfileContentAdmin(USER_ID, 'Offensive bio');

    expect(mocks.expireLeaderboards).toHaveBeenCalledTimes(1);
  });

  it('answers profileNotFound for a missing or deleted profile, writing nothing', async () => {
    mocks.selectFromWhere.mockReturnValue([]);

    expect(await resetProfileContentAdmin(USER_ID, 'Offensive bio')).toEqual({
      error: 'profileNotFound',
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.clearAvatar).not.toHaveBeenCalled();
  });

  it('requires a reason', async () => {
    expect(await resetProfileContentAdmin(USER_ID, '')).toEqual({ error: 'reasonRequired' });
  });
});
