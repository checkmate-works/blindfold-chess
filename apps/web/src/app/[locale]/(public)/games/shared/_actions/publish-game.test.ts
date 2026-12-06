import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser } from '@/lib/__mocks__/auth';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';

const mockValidate = vi.fn();
const mockDeriveColumns = vi.fn();
const mockPublishGame = vi.fn();
const mockNotifyFollowers = vi.fn();
const mockEvaluateRanks = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/moderation/ban');
vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/security/rate-limit-ip', () => ({
  guardByIpRateLimit: async () => null,
}));

vi.mock('@/lib/games/publish-game', () => ({
  validatePublishSnapshot: (...args: unknown[]) => mockValidate(...args),
  deriveGameColumns: (...args: unknown[]) => mockDeriveColumns(...args),
}));

vi.mock('@/lib/db/games-write', () => ({
  publishGame: (...args: unknown[]) => mockPublishGame(...args),
}));

vi.mock('@/lib/notifications/notification', () => ({
  notifyFollowersOfNewGame: (...args: unknown[]) => mockNotifyFollowers(...args),
}));

vi.mock('@/lib/db/rank-grant-flow', () => ({
  evaluateRanksAndRefreshEntitlements: (...args: unknown[]) => mockEvaluateRanks(...args),
}));

vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: () => ({ success: false, error: 'unexpected_error' }),
}));

const AUTHOR = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const GAME_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

const { publishGameAction } = await import('./publish-game');

type PublishInput = Parameters<typeof publishGameAction>[0];
const INPUT = { title: 'My game', description: 'A short note' } as unknown as PublishInput;

describe('publishGameAction terms acceptance', () => {
  beforeEach(() => {
    getOptionalUser.mockResolvedValue({ id: AUTHOR });
    mockValidate.mockReturnValue({ ok: true, game: { title: 'My game' } });
    mockDeriveColumns.mockReturnValue({});
    mockPublishGame.mockResolvedValue({ id: GAME_ID });
    mockEvaluateRanks.mockResolvedValue([]);
  });

  it('refuses a signed-in author who has not accepted the current terms and writes nothing', async () => {
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });

    expect(await publishGameAction(INPUT)).toEqual({
      success: false,
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(AUTHOR);
    expect(mockPublishGame).not.toHaveBeenCalled();
    expect(mockNotifyFollowers).not.toHaveBeenCalled();
    expect(mockEvaluateRanks).not.toHaveBeenCalled();
  });

  it('publishes for a signed-in author who has accepted', async () => {
    expect(await publishGameAction(INPUT)).toEqual({ success: true, id: GAME_ID });
    expect(mockPublishGame).toHaveBeenCalledWith(expect.objectContaining({ authorId: AUTHOR }));
  });

  // An account-less author has no account to hold an acceptance, so
  // publishing without signing in stays open and returns a manage token.
  it('lets an account-less author publish without a terms check', async () => {
    getOptionalUser.mockResolvedValue(null);
    mockPublishGame.mockResolvedValue({ id: GAME_ID, manageToken: 'manage-token' });

    expect(await publishGameAction(INPUT)).toEqual({
      success: true,
      id: GAME_ID,
      manageToken: 'manage-token',
    });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(mockPublishGame).toHaveBeenCalledWith(expect.objectContaining({ authorId: null }));
  });
});
