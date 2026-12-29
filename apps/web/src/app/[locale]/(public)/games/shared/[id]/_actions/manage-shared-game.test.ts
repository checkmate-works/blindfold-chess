import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser } from '@/lib/__mocks__/auth';
import { MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from '@/lib/games/publish-constants';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import {
  CURRENT_TERMS_VERSION,
  TERMS_ACCEPTANCE_REQUIRED_ERROR,
  TERMS_VERSION_MISMATCH_ERROR,
} from '@/lib/legal/terms';
import { isUserBanned } from '@/lib/moderation/__mocks__/ban';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

const mockAuthorize = vi.fn();
const mockUpdateFields = vi.fn();
const mockSoftDelete = vi.fn();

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

vi.mock('@/lib/db/games-auth', () => ({
  authorizeGameMutation: (...args: unknown[]) => mockAuthorize(...args),
}));

vi.mock('@/lib/db/games-write', () => ({
  softDeleteSharedGame: (...args: unknown[]) => mockSoftDelete(...args),
  updateSharedGameFields: (...args: unknown[]) => mockUpdateFields(...args),
}));

vi.mock('@/lib/legal/terms-acceptance');
vi.mock('@/lib/moderation/ban');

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

  it('refuses a suspended owner and writes nothing', async () => {
    isUserBanned.mockResolvedValueOnce(true);

    expect(await updateSharedGameAction({ gameId: GAME_ID, title: 'My game' })).toEqual({
      success: false,
      error: 'forbidden',
    });
    expect(isUserBanned).toHaveBeenCalledWith(CALLER);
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

describe('updateSharedGameAction text rules', () => {
  beforeEach(() => {
    afterCallbacks.length = 0;
    getOptionalUser.mockResolvedValue({ id: CALLER });
    mockAuthorize.mockResolvedValue('ok');
    mockUpdateFields.mockResolvedValue(undefined);
  });

  // Publishing refuses the same words in the same two fields; editing must
  // not be the way around it.
  it.each([
    ['title', { title: 'you retard' }],
    ['description', { title: 'My game', description: 'you retard' }],
  ])(
    'refuses a blocked word in the %s with the publish error and writes nothing',
    async (_f, fields) => {
      expect(await updateSharedGameAction({ gameId: GAME_ID, ...fields })).toEqual({
        success: false,
        error: OBJECTIONABLE_CONTENT_ERROR,
      });
      expect(mockUpdateFields).not.toHaveBeenCalled();
      expect(afterCallbacks).toHaveLength(0);
    }
  );

  it.each([
    ['a blank title', { title: '   ' }, 'invalid_title'],
    ['a title that is not text', { title: 42 }, 'invalid_title'],
    ['an over-long title', { title: 'x'.repeat(MAX_TITLE_LENGTH + 1) }, 'invalid_title'],
    ['a description that is not text', { title: 'My game', description: 7 }, 'invalid_description'],
    [
      'an over-long description',
      { title: 'My game', description: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1) },
      'invalid_description',
    ],
    ['the title first when both are invalid', { title: '', description: 7 }, 'invalid_title'],
  ])('refuses %s and writes nothing', async (_case, fields, error) => {
    const input = { gameId: GAME_ID, ...fields } as Parameters<typeof updateSharedGameAction>[0];
    expect(await updateSharedGameAction(input)).toEqual({ success: false, error });
    expect(mockUpdateFields).not.toHaveBeenCalled();
  });

  it.each([
    [' Note ', 'Note'],
    ['   ', null],
    [null, null],
  ])('stores the description %o as %o, beside the trimmed title', async (description, stored) => {
    await updateSharedGameAction({ gameId: GAME_ID, title: '  My game ', description });
    expect(mockUpdateFields.mock.lastCall?.[1]).toEqual({
      title: 'My game',
      description: stored,
    });
  });

  it('sends the edited text to the text check once the response is out', async () => {
    await updateSharedGameAction({ gameId: GAME_ID, title: 'My game' });

    expect(checkGameTextNow).not.toHaveBeenCalled();
    for (const callback of afterCallbacks.splice(0)) await callback();
    expect(checkGameTextNow).toHaveBeenCalledWith(GAME_ID);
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
