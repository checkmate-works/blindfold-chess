import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import {
  CURRENT_TERMS_VERSION,
  TERMS_ACCEPTANCE_REQUIRED_ERROR,
  TERMS_VERSION_MISMATCH_ERROR,
} from '@/lib/legal/terms';
import { isUserBanned } from '@/lib/moderation/__mocks__/ban';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import { type PublishGameInput, publishGameForAuthor } from './publish-game-for-author';

vi.mock('@/lib/moderation/ban');
vi.mock('@/lib/legal/terms-acceptance');

const publishGame = vi.fn();
vi.mock('@/lib/db/games-write', () => ({
  publishGame: (...args: unknown[]) => publishGame(...args),
}));
const notifyFollowersOfNewGame = vi.fn();
vi.mock('@/lib/notifications/notification', () => ({
  notifyFollowersOfNewGame: (...args: unknown[]) => notifyFollowersOfNewGame(...args),
}));
const evaluateRanksAfterCreate = vi.fn();
vi.mock('@/lib/db/rank-evaluation', () => ({
  evaluateRanksAfterCreate: (...args: unknown[]) => evaluateRanksAfterCreate(...args),
}));

const AUTHOR = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const GAME_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const RANK = { slug: '1kyu', level: 1, color: null };

const INPUT: PublishGameInput = {
  title: 'My game',
  description: 'A short note',
  moves: ['e4', 'e5', 'Nf3'],
  playerColor: 'white',
  engineConfig: { kind: 'stockfish', skillLevel: 5 },
  result: 'win',
};

const member = (input: PublishGameInput = INPUT) =>
  publishGameForAuthor({ authorId: AUTHOR, input });

function expectNothingWritten() {
  expect(publishGame).not.toHaveBeenCalled();
  expect(notifyFollowersOfNewGame).not.toHaveBeenCalled();
  expect(evaluateRanksAfterCreate).not.toHaveBeenCalled();
}

describe('publishGameForAuthor', () => {
  beforeEach(() => {
    publishGame.mockReset().mockResolvedValue({ id: GAME_ID });
    notifyFollowersOfNewGame.mockReset();
    evaluateRanksAfterCreate.mockReset().mockResolvedValue([]);
    isUserBanned.mockClear();
    requireCurrentTermsAcceptance.mockClear();
  });

  it('publishes a member’s game, notifies their followers and returns the ranks it granted', async () => {
    evaluateRanksAfterCreate.mockResolvedValueOnce([RANK]);

    expect(await member()).toEqual({ ok: true, id: GAME_ID, grantedRanks: [RANK] });
    expect(publishGame).toHaveBeenCalledWith(
      expect.objectContaining({
        authorId: AUTHOR,
        acceptedTermsVersion: undefined,
        game: expect.objectContaining({ title: 'My game', description: 'A short note' }),
        columns: expect.objectContaining({ engineKind: 'stockfish', moveCount: 3 }),
      })
    );
    expect(notifyFollowersOfNewGame).toHaveBeenCalledWith({ actorId: AUTHOR, gameId: GAME_ID });
    expect(evaluateRanksAfterCreate).toHaveBeenCalledWith(AUTHOR, 'game publish');
  });

  it('refuses a banned member before anything else', async () => {
    isUserBanned.mockResolvedValueOnce(true);

    expect(await member()).toEqual({ ok: false, error: 'forbidden' });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it('refuses a member who has not accepted the current terms', async () => {
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });

    expect(await member()).toEqual({ ok: false, error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expectNothingWritten();
  });

  it('answers the snapshot’s own error for moves that are not legal', async () => {
    expect(await member({ ...INPUT, moves: ['e4', 'e4'] })).toEqual({
      ok: false,
      error: 'illegal_moves',
    });
    expectNothingWritten();
  });

  it.each([
    ['title', { title: 'you slut' }],
    ['description', { description: 'played like a retard' }],
  ])('refuses a blocked word in the %s', async (_field, overrides) => {
    expect(await member({ ...INPUT, ...overrides })).toEqual({
      ok: false,
      error: OBJECTIONABLE_CONTENT_ERROR,
    });
    expectNothingWritten();
  });

  it('keeps the title’s own error for an empty title rather than the block-list error', async () => {
    expect(await member({ ...INPUT, title: '   ' })).toEqual({ ok: false, error: 'invalid_title' });
  });

  it('publishes an account-less game with the accepted terms version and returns its manage token', async () => {
    publishGame.mockResolvedValueOnce({ id: GAME_ID, manageToken: 'manage-token' });

    expect(
      await publishGameForAuthor({
        authorId: null,
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        input: INPUT,
      })
    ).toEqual({ ok: true, id: GAME_ID, manageToken: 'manage-token', grantedRanks: [] });
    expect(publishGame).toHaveBeenCalledWith(
      expect.objectContaining({ authorId: null, acceptedTermsVersion: CURRENT_TERMS_VERSION })
    );
    expect(isUserBanned).not.toHaveBeenCalled();
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(notifyFollowersOfNewGame).not.toHaveBeenCalled();
    expect(evaluateRanksAfterCreate).not.toHaveBeenCalled();
  });

  it.each([undefined, '2000-01-01'])(
    'never stores an account-less game under terms version %s',
    async (acceptedTermsVersion) => {
      expect(
        await publishGameForAuthor({ authorId: null, acceptedTermsVersion, input: INPUT })
      ).toEqual({ ok: false, error: TERMS_VERSION_MISMATCH_ERROR });
      expectNothingWritten();
    }
  );
});
