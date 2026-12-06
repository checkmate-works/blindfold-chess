import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser } from '@/lib/__mocks__/auth';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';

const mockAuthorize = vi.fn();
const mockUpdateFields = vi.fn();
const mockSoftDelete = vi.fn();

vi.mock('@/lib/auth');

vi.mock('@/lib/db/games-auth', () => ({
  authorizeGameMutation: (...args: unknown[]) => mockAuthorize(...args),
}));

vi.mock('@/lib/db/games-write', () => ({
  softDeleteSharedGame: (...args: unknown[]) => mockSoftDelete(...args),
  updateSharedGameFields: (...args: unknown[]) => mockUpdateFields(...args),
}));

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: () => ({ success: false, error: 'unexpected_error' }),
}));

const CALLER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const GAME_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

const { deleteSharedGameAction, updateSharedGameAction } = await import('./manage-shared-game');

describe('updateSharedGameAction terms acceptance', () => {
  beforeEach(() => {
    getOptionalUser.mockResolvedValue({ id: CALLER });
    mockAuthorize.mockResolvedValue('ok');
    mockUpdateFields.mockResolvedValue(undefined);
  });

  it('refuses a signed-in owner who has not accepted the current terms and writes nothing', async () => {
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });

    expect(await updateSharedGameAction({ gameId: GAME_ID, title: 'My game' })).toEqual({
      success: false,
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(CALLER);
    expect(mockAuthorize).not.toHaveBeenCalled();
    expect(mockUpdateFields).not.toHaveBeenCalled();
  });

  it('updates the title for a signed-in owner who has accepted', async () => {
    expect(await updateSharedGameAction({ gameId: GAME_ID, title: 'My game' })).toEqual({
      success: true,
    });
    expect(mockUpdateFields).toHaveBeenCalledWith(GAME_ID, { title: 'My game', description: null });
  });

  // An account-less owner has no account to hold an acceptance, and the game
  // itself was published without one, so the manage-token path stays open.
  it('lets an account-less owner edit through the manage token without a terms check', async () => {
    getOptionalUser.mockResolvedValue(null);

    expect(
      await updateSharedGameAction({ gameId: GAME_ID, title: 'My game', token: 'manage-token' })
    ).toEqual({ success: true });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(mockAuthorize).toHaveBeenCalledWith({
      gameId: GAME_ID,
      userId: null,
      token: 'manage-token',
    });
  });
});

describe('deleteSharedGameAction', () => {
  beforeEach(() => {
    getOptionalUser.mockResolvedValue({ id: CALLER });
    mockAuthorize.mockResolvedValue('ok');
  });

  // Removing one's own content publishes nothing, so it is never gated.
  it('deletes without consulting terms acceptance', async () => {
    expect(await deleteSharedGameAction(GAME_ID)).toEqual({ success: true });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(mockSoftDelete).toHaveBeenCalledWith(GAME_ID);
  });
});
