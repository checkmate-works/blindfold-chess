import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type ShownProblem,
  readPositionEditRequestSubmit,
  submitMobilePositionEditRequest,
} from './position-edit-requests';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/moderation/block', () => ({ getBlockedUserIds: vi.fn() }));
vi.mock('@/lib/themes/queries', () => ({ getAllAvailableThemes: vi.fn() }));
vi.mock('@/lib/position-edit-requests/queries', () => ({
  getLinkedChunkIdsForPosition: vi.fn(),
  getLinkedThemeIdsForPosition: vi.fn(),
}));
vi.mock('./chunks', () => ({ readMobileChunksByIds: vi.fn() }));
const submitForUser = vi.fn();
vi.mock('@/lib/position-edit-requests/mutations', () => ({
  submitPositionEditRequestForUser: (...args: unknown[]) => submitForUser(...args),
  resolvePositionEditRequestForUser: vi.fn(),
}));

const PROBLEM: ShownProblem = { id: 'problem-1', ownerId: 'owner-1', blockedIds: [] };
const BODY = { proposedThemeIds: ['t'], proposedChunkIds: [], comment: 'why' };

describe('readPositionEditRequestSubmit', () => {
  it('reads the two lists of ids and an optional reason', () => {
    expect(readPositionEditRequestSubmit(BODY)).toEqual(BODY);
    expect(
      readPositionEditRequestSubmit({ proposedThemeIds: [], proposedChunkIds: ['c'] })
    ).toEqual({ proposedThemeIds: [], proposedChunkIds: ['c'], comment: undefined });
  });

  it.each([
    ['not an object', 'x'],
    ['a missing list', { proposedThemeIds: [] }],
    ['a list that holds a non-string', { proposedThemeIds: [1], proposedChunkIds: [] }],
    ['a reason that is not text', { ...BODY, comment: 3 }],
    [
      'more ids than any form sends',
      { proposedThemeIds: Array.from({ length: 101 }, () => 'x'), proposedChunkIds: [] },
    ],
  ])('refuses %s', (_name, body) => {
    expect(readPositionEditRequestSubmit(body)).toBeNull();
  });
});

describe('submitMobilePositionEditRequest', () => {
  beforeEach(() => submitForUser.mockReset());

  it("sends the suggestion through the web's core for the problem it was read for", async () => {
    submitForUser.mockResolvedValue({ success: true, id: 'request-1' });

    expect(await submitMobilePositionEditRequest('user-1', PROBLEM, BODY)).toEqual({
      id: 'request-1',
    });
    expect(submitForUser).toHaveBeenCalledWith('user-1', {
      positionId: 'problem-1',
      payload: BODY,
    });
  });

  it.each([
    ['nothingToAdd', 'nothingToAdd', 422],
    ['tooManyTags', 'tooManyTags', 422],
    ['invalidChunk', 'invalidChunk', 422],
    ['commentTooLong', 'commentTooLong', 422],
    ['ownerCannotPropose', 'ownerCannotPropose', 403],
    ['alreadyHasPending', 'alreadyHasPending', 409],
    ['notFound', 'notFound', 404],
    // A code the app has no words for must not tell it more than "not found".
    ['unauthorized', 'notFound', 404],
  ])('answers the core’s %s as %s with %i', async (code, error, status) => {
    submitForUser.mockResolvedValue({ error: code });

    expect(await submitMobilePositionEditRequest('user-1', PROBLEM, BODY)).toEqual({
      error,
      status,
    });
  });
});
