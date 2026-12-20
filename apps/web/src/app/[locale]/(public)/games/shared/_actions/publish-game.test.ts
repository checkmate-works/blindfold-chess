import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser } from '@/lib/__mocks__/auth';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import {
  CURRENT_TERMS_VERSION,
  TERMS_ACCEPTANCE_REQUIRED_ERROR,
  TERMS_VERSION_MISMATCH_ERROR,
} from '@/lib/legal/terms';

const mockValidate = vi.fn();
const mockDeriveColumns = vi.fn();
const mockPublishGame = vi.fn();
const mockNotifyFollowers = vi.fn();
const mockEvaluateRanks = vi.fn();

vi.mock('@/lib/auth');

// `after()` needs a request scope that a unit test does not have; collect the
// callbacks instead and run them where a test asserts on their effect.
const afterCallbacks: (() => Promise<void>)[] = [];
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (callback: () => Promise<void>) => {
    afterCallbacks.push(callback);
  },
}));

const checkGameTextNow = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-texts', () => ({
  checkGameTextNow: (...args: unknown[]) => checkGameTextNow(...args),
}));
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
    expect(afterCallbacks).toHaveLength(0);
    expect(mockNotifyFollowers).not.toHaveBeenCalled();
    expect(mockEvaluateRanks).not.toHaveBeenCalled();
  });

  it('publishes for a signed-in author who has accepted', async () => {
    expect(await publishGameAction(INPUT)).toEqual({ success: true, id: GAME_ID });
    expect(mockPublishGame).toHaveBeenCalledWith(expect.objectContaining({ authorId: AUTHOR }));
  });

  it("sends the new game's text to the text check once the response is out", async () => {
    afterCallbacks.length = 0;
    await publishGameAction(INPUT);

    expect(checkGameTextNow).not.toHaveBeenCalled();
    for (const callback of afterCallbacks.splice(0)) await callback();
    expect(checkGameTextNow).toHaveBeenCalledWith(GAME_ID);
  });

  it.each([undefined, '2000-01-01'])(
    'rejects an anonymous publication with version %s before writing',
    async (acceptedTermsVersion) => {
      getOptionalUser.mockResolvedValue(null);
      expect(await publishGameAction({ ...INPUT, acceptedTermsVersion })).toEqual({
        success: false,
        error: TERMS_VERSION_MISMATCH_ERROR,
      });
      expect(mockPublishGame).not.toHaveBeenCalled();
    }
  );

  // Anonymous acceptance is supplied explicitly and stored with the manage token.
  it('lets an account-less author publish with the displayed terms version', async () => {
    getOptionalUser.mockResolvedValue(null);
    mockPublishGame.mockResolvedValue({ id: GAME_ID, manageToken: 'manage-token' });

    expect(
      await publishGameAction({ ...INPUT, acceptedTermsVersion: CURRENT_TERMS_VERSION })
    ).toEqual({
      success: true,
      id: GAME_ID,
      manageToken: 'manage-token',
    });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(mockPublishGame).toHaveBeenCalledWith(expect.objectContaining({ authorId: null }));
  });
});
