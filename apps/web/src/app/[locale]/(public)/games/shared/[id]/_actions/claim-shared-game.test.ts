import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateGuardAndRequireProfile as mockGuard } from '@/lib/__mocks__/auth';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';

const mockAuthorize = vi.fn();
const mockClaim = vi.fn();
const mockEvaluateRanks = vi.fn();
const mockCookieRefresh = vi.fn();
const mockGameLookup = vi.fn();
const mockLogActivityEvent = vi.fn();

vi.mock('@/lib/users/activity-log', () => ({
  logActivityEvent: (...args: unknown[]) => mockLogActivityEvent(...args),
}));

vi.mock('@/lib/auth');
vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/db/games-auth', () => ({
  authorizeGameMutation: (...args: unknown[]) => mockAuthorize(...args),
}));

vi.mock('@/lib/db/games-read', () => ({
  getLiveGameAuthorId: (...args: unknown[]) => mockGameLookup(...args),
}));

vi.mock('@/lib/db/games-write', () => ({
  claimSharedGame: (...args: unknown[]) => mockClaim(...args),
}));

vi.mock('@/lib/db/rank-evaluation', () => ({
  evaluateRanksAfterCreate: (...args: unknown[]) => mockEvaluateRanks(...args),
}));

vi.mock('@/lib/ads/ads-hidden-cookie-writer', () => ({
  refreshAdsHiddenCookieOnDanPromotion: (...args: unknown[]) => mockCookieRefresh(...args),
}));

vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: () => ({ success: false, error: 'unexpected_error' }),
}));

const GAME_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const TOKEN = 'raw-manage-token';

const { claimSharedGameAction } = await import('./claim-shared-game');

describe('claimSharedGameAction', () => {
  beforeEach(() => {
    mockGuard.mockResolvedValue({ user: { id: USER_ID } });
    mockAuthorize.mockResolvedValue('ok');
    mockClaim.mockResolvedValue(true);
    mockEvaluateRanks.mockResolvedValue([]);
    mockGameLookup.mockResolvedValue(null);
  });

  it('does not claim a game before current terms acceptance', async () => {
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expect(await claimSharedGameAction(GAME_ID, TOKEN)).toEqual({
      success: false,
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(mockClaim).not.toHaveBeenCalled();
    expect(mockAuthorize).not.toHaveBeenCalled();
  });

  it('rejects a malformed game id without touching auth', async () => {
    const result = await claimSharedGameAction('not-a-uuid', TOKEN);

    expect(result).toEqual({ success: false, error: 'invalid_input' });
    expect(mockGuard).not.toHaveBeenCalled();
  });

  it('rejects an empty token', async () => {
    const result = await claimSharedGameAction(GAME_ID, '');

    expect(result).toEqual({ success: false, error: 'invalid_input' });
    expect(mockGuard).not.toHaveBeenCalled();
  });

  it('propagates guard errors (signed out / banned / no profile)', async () => {
    mockGuard.mockResolvedValue({ error: 'profileRequired' });

    const result = await claimSharedGameAction(GAME_ID, TOKEN);

    expect(result).toEqual({ success: false, error: 'profileRequired' });
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it('authorizes via the token ONLY — never via the session author path', async () => {
    await claimSharedGameAction(GAME_ID, TOKEN);

    expect(mockAuthorize).toHaveBeenCalledWith({ gameId: GAME_ID, userId: null, token: TOKEN });
  });

  it('rejects a bad token as forbidden without claiming', async () => {
    mockAuthorize.mockResolvedValue('forbidden');

    const result = await claimSharedGameAction(GAME_ID, TOKEN);

    expect(result).toEqual({ success: false, error: 'forbidden' });
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it('maps a cross-device double claim (token row already gone, game has an author) to already_claimed', async () => {
    mockAuthorize.mockResolvedValue('forbidden');
    mockGameLookup.mockResolvedValue('someone-else');

    const result = await claimSharedGameAction(GAME_ID, TOKEN);

    expect(result).toEqual({ success: false, error: 'already_claimed' });
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it('keeps forbidden for a genuinely wrong token on a still-authorless game', async () => {
    mockAuthorize.mockResolvedValue('forbidden');
    mockGameLookup.mockResolvedValue(null);

    const result = await claimSharedGameAction(GAME_ID, TOKEN);

    expect(result).toEqual({ success: false, error: 'forbidden' });
    expect(mockClaim).not.toHaveBeenCalled();
  });

  it('maps a lost claim race to already_claimed and skips rank evaluation', async () => {
    mockClaim.mockResolvedValue(false);

    const result = await claimSharedGameAction(GAME_ID, TOKEN);

    expect(result).toEqual({ success: false, error: 'already_claimed' });
    expect(mockEvaluateRanks).not.toHaveBeenCalled();
    expect(mockLogActivityEvent).not.toHaveBeenCalled();
  });

  it('records the claim in the activity log, including any minted ranks (issue #95)', async () => {
    mockEvaluateRanks.mockResolvedValue([{ slug: '1dan', level: 110, color: 'black' }]);

    await claimSharedGameAction(GAME_ID, TOKEN);

    expect(mockLogActivityEvent).toHaveBeenCalledWith({
      userId: USER_ID,
      action: 'claim_game',
      targetType: 'game',
      targetId: GAME_ID,
      metadata: { grantedRanks: ['1dan'] },
    });
  });

  it('does not log a claim when authorization fails', async () => {
    mockAuthorize.mockResolvedValue('forbidden');

    await claimSharedGameAction(GAME_ID, TOKEN);

    expect(mockLogActivityEvent).not.toHaveBeenCalled();
  });

  it('re-evaluates ranks on success and surfaces the grants', async () => {
    const granted = [{ slug: '1kyu', level: 50, color: 'brown' }];
    mockEvaluateRanks.mockResolvedValue(granted);

    const result = await claimSharedGameAction(GAME_ID, TOKEN);

    expect(mockClaim).toHaveBeenCalledWith(GAME_ID, USER_ID);
    expect(mockEvaluateRanks).toHaveBeenCalledWith(USER_ID, 'game claim');
    expect(mockCookieRefresh).toHaveBeenCalledWith(USER_ID, granted);
    expect(result).toEqual({ success: true, grantedRanks: granted });
  });

  it('omits grantedRanks when nothing was granted (e.g. a non-qualifying game)', async () => {
    const result = await claimSharedGameAction(GAME_ID, TOKEN);

    expect(result).toEqual({ success: true });
  });
});
