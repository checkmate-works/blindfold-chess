import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_DESCRIPTION_LENGTH } from '@/lib/games/publish-constants';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import {
  deleteSharedGameForOwner,
  sharedGameWriteResponse,
  updateSharedGameForOwner,
} from './shared-game-writes';

vi.mock('@/lib/legal/terms-acceptance');

const authorizeGameMutation = vi.fn();
vi.mock('@/lib/db/games-auth', () => ({
  authorizeGameMutation: (...args: unknown[]) => authorizeGameMutation(...args),
}));
const updateSharedGameFields = vi.fn();
const softDeleteSharedGame = vi.fn();
vi.mock('@/lib/db/games-write', () => ({
  updateSharedGameFields: (...args: unknown[]) => updateSharedGameFields(...args),
  softDeleteSharedGame: (...args: unknown[]) => softDeleteSharedGame(...args),
  publishGame: vi.fn(),
}));

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

beforeEach(() => {
  authorizeGameMutation.mockReset().mockResolvedValue('ok');
  updateSharedGameFields.mockReset().mockResolvedValue(undefined);
  softDeleteSharedGame.mockReset().mockResolvedValue(undefined);
  requireCurrentTermsAcceptance.mockClear();
});

describe('updateSharedGameForOwner', () => {
  it('writes the trimmed title and description of the member’s own game', async () => {
    expect(
      await updateSharedGameForOwner(USER, ID, { title: '  New title ', description: ' Note ' })
    ).toEqual({ success: true });
    expect(authorizeGameMutation).toHaveBeenCalledWith({ gameId: ID, userId: USER, token: null });
    expect(updateSharedGameFields).toHaveBeenCalledWith(ID, {
      title: 'New title',
      description: 'Note',
    });
  });

  it.each([undefined, null, '   '])('clears the description given %o', async (description) => {
    await updateSharedGameForOwner(USER, ID, { title: 'Title', description });
    expect(updateSharedGameFields).toHaveBeenCalledWith(ID, { title: 'Title', description: null });
  });

  it.each(['forbidden', 'not_found'])(
    'answers notFound when the ownership check says %s, so another member’s game is not revealed',
    async (auth) => {
      authorizeGameMutation.mockResolvedValueOnce(auth);
      expect(await updateSharedGameForOwner(USER, ID, { title: 'Title' })).toEqual({
        error: 'notFound',
      });
      expect(updateSharedGameFields).not.toHaveBeenCalled();
    }
  );

  it('answers notFound for an id that is not a UUID without querying', async () => {
    expect(await updateSharedGameForOwner(USER, 'nope', { title: 'Title' })).toEqual({
      error: 'notFound',
    });
    expect(authorizeGameMutation).not.toHaveBeenCalled();
  });

  it.each([
    [{ title: '   ' }, 'invalid_title'],
    [{ title: 42 }, 'invalid_title'],
    [{ title: 'Title', description: 7 }, 'invalid_description'],
    [
      { title: 'Title', description: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1) },
      'invalid_description',
    ],
    [{ title: 'you slut' }, OBJECTIONABLE_CONTENT_ERROR],
    [{ title: 'Title', description: 'played like a retard' }, OBJECTIONABLE_CONTENT_ERROR],
  ])('refuses %o with %s and writes nothing', async (input, error) => {
    expect(await updateSharedGameForOwner(USER, ID, input)).toEqual({ error });
    expect(updateSharedGameFields).not.toHaveBeenCalled();
  });

  it('refuses a member who has not accepted the current terms', async () => {
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expect(await updateSharedGameForOwner(USER, ID, { title: 'Title' })).toEqual({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(updateSharedGameFields).not.toHaveBeenCalled();
  });
});

describe('deleteSharedGameForOwner', () => {
  it('soft-deletes the member’s own game without asking for the terms', async () => {
    expect(await deleteSharedGameForOwner(USER, ID)).toEqual({ success: true });
    expect(softDeleteSharedGame).toHaveBeenCalledWith(ID);
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
  });

  it.each(['forbidden', 'not_found'])('answers notFound when ownership is %s', async (auth) => {
    authorizeGameMutation.mockResolvedValueOnce(auth);
    expect(await deleteSharedGameForOwner(USER, ID)).toEqual({ error: 'notFound' });
    expect(softDeleteSharedGame).not.toHaveBeenCalled();
  });

  it('answers notFound for an id that is not a UUID', async () => {
    expect(await deleteSharedGameForOwner(USER, 'nope')).toEqual({ error: 'notFound' });
    expect(authorizeGameMutation).not.toHaveBeenCalled();
  });
});

describe('sharedGameWriteResponse', () => {
  it.each([
    [{ success: true } as const, 200, { success: true }],
    [{ error: 'notFound' }, 404, { error: 'notFound' }],
    [{ error: TERMS_ACCEPTANCE_REQUIRED_ERROR }, 403, { error: TERMS_ACCEPTANCE_REQUIRED_ERROR }],
    [{ error: 'invalid_title' }, 422, { error: 'invalid_title' }],
    [{ error: OBJECTIONABLE_CONTENT_ERROR }, 422, { error: OBJECTIONABLE_CONTENT_ERROR }],
  ])('answers %o with %i', async (result, status, body) => {
    const response = sharedGameWriteResponse(result);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(body);
  });
});
