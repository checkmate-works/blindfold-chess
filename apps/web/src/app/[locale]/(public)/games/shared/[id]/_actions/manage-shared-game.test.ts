import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser } from '@/lib/__mocks__/auth';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import {
  CURRENT_TERMS_VERSION,
  TERMS_ACCEPTANCE_REQUIRED_ERROR,
  TERMS_VERSION_MISMATCH_ERROR,
} from '@/lib/legal/terms';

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
    expect(mockUpdateFields).toHaveBeenCalledWith(
      GAME_ID,
      { title: 'My game', description: null },
      undefined
    );
  });

  it.each([undefined, '2000-01-01'])(
    'rejects an anonymous edit with version %s before writing',
    async (acceptedTermsVersion) => {
      getOptionalUser.mockResolvedValue(null);
      expect(
        await updateSharedGameAction({
          gameId: GAME_ID,
          title: 'My game',
          token: 'manage-token',
          acceptedTermsVersion,
        })
      ).toEqual({ success: false, error: TERMS_VERSION_MISMATCH_ERROR });
      expect(mockUpdateFields).not.toHaveBeenCalled();
    }
  );

  // Anonymous edits carry the currently displayed version.
  it('lets an account-less owner edit through the manage token with the displayed terms version', async () => {
    getOptionalUser.mockResolvedValue(null);

    expect(
      await updateSharedGameAction({
        gameId: GAME_ID,
        title: 'My game',
        token: 'manage-token',
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
      })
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
