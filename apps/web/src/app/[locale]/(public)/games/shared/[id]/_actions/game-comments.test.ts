import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateGuardAndRequireProfile as mockAuthenticateAndGuard } from '@/lib/__mocks__/auth';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { MAX_CONTENT_LENGTH, OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

const mockInsertGameComment = vi.fn();
const mockGetGameCommentAuthorId = vi.fn();
const mockEditGameComment = vi.fn();
const mockGetPublicGameAuthorId = vi.fn();
const mockGetGameCommentParent = vi.fn();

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

const mockCheckGameCommentTextNow = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-comment-texts', () => ({
  checkGameCommentTextNow: (...args: unknown[]) => mockCheckGameCommentTextNow(...args),
}));

vi.mock('@/lib/db/game-comments', () => ({
  GAME_COMMENT_LIKE_TARGET: 'game_comment',
  editGameComment: (...args: unknown[]) => mockEditGameComment(...args),
  getGameCommentAuthorId: (...args: unknown[]) => mockGetGameCommentAuthorId(...args),
  getGameCommentParent: (...args: unknown[]) => mockGetGameCommentParent(...args),
  getGameCommentTarget: vi.fn(),
  insertGameComment: (...args: unknown[]) => mockInsertGameComment(...args),
  softDeleteGameComment: vi.fn(),
}));

vi.mock('@/lib/db/games-read', () => ({
  getPublicGameAuthorId: (...args: unknown[]) => mockGetPublicGameAuthorId(...args),
}));

vi.mock('@/lib/db/like-actions', () => ({
  performEntityToggleLike: vi.fn(),
}));

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/moderation/block');

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: () => ({ success: false, error: 'unexpected_error' }),
}));

const CALLER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const OWNER = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const GAME_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const COMMENT_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

// Loaded once at module scope rather than inside each `it`: pulling this
// graph costs a few hundred milliseconds, and inside a test body that cost is
// charged to vitest's 5s `testTimeout`, which the first test can cross when
// the suite is competing for CPU. Later tests hit the module cache, so the
// symptom is one flaky test rather than a slow file. The `vi.mock` calls
// above are hoisted over this statement, so the load needs no per-test setup.
const { addGameCommentAction, editGameCommentAction } = await import('./game-comments');

describe('addGameCommentAction body validation', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: CALLER } });
    mockGetPublicGameAuthorId.mockResolvedValue(OWNER);
    mockInsertGameComment.mockResolvedValue({
      id: COMMENT_ID,
      createdAt: new Date('2026-07-30T00:00:00Z'),
      updatedAt: new Date('2026-07-30T00:00:00Z'),
    });
  });

  it('rejects a whitespace-only body as invalid_body', async () => {
    const result = await addGameCommentAction({ gameId: GAME_ID, ply: null, body: '   ' });

    expect(result).toEqual({ success: false, error: 'invalid_body' });
    expect(mockInsertGameComment).not.toHaveBeenCalled();
  });

  it('rejects a body whose trimmed length exceeds MAX_CONTENT_LENGTH as invalid_body', async () => {
    const result = await addGameCommentAction({
      gameId: GAME_ID,
      ply: null,
      body: 'a'.repeat(MAX_CONTENT_LENGTH + 1),
    });

    expect(result).toEqual({ success: false, error: 'invalid_body' });
    expect(mockInsertGameComment).not.toHaveBeenCalled();
  });

  // Same rule as every other body surface: the limit is measured after
  // trimming, because the trimmed value is what gets stored.
  it('accepts 1998 characters followed by five spaces and stores the trimmed body', async () => {
    const body = 'a'.repeat(1998);
    const result = await addGameCommentAction({ gameId: GAME_ID, ply: 3, body: `${body}     ` });

    expect(result).toMatchObject({ success: true, id: COMMENT_ID });
    expect(mockInsertGameComment).toHaveBeenCalledWith(expect.objectContaining({ body }));
  });

  // Only the server knows the block list, so this refusal keeps its own code
  // for the thread to explain, unlike the empty / too-long cases.
  it('rejects a body with a blocked word with its own code and stores nothing', async () => {
    const result = await addGameCommentAction({ gameId: GAME_ID, ply: null, body: 'you retard' });

    expect(result).toEqual({ success: false, error: OBJECTIONABLE_CONTENT_ERROR });
    expect(mockInsertGameComment).not.toHaveBeenCalled();
  });
});

describe('addGameCommentAction for a member who has not accepted the current terms', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: CALLER } });
    mockGetPublicGameAuthorId.mockResolvedValue(OWNER);
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
  });

  it('refuses the comment before looking up the game and stores nothing', async () => {
    expect(await addGameCommentAction({ gameId: GAME_ID, ply: null, body: 'hello' })).toEqual({
      success: false,
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(CALLER);
    expect(mockGetPublicGameAuthorId).not.toHaveBeenCalled();
    expect(mockInsertGameComment).not.toHaveBeenCalled();
  });
});

describe('addGameCommentAction on a game the shared page does not serve', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: CALLER } });
    // Missing, deleted, or not public: the lookup has no author to give.
    mockGetPublicGameAuthorId.mockResolvedValue(undefined);
  });

  it('stores nothing for a top-level comment', async () => {
    expect(await addGameCommentAction({ gameId: GAME_ID, ply: null, body: 'hello' })).toEqual({
      success: false,
      error: 'not_found',
    });
    expect(mockInsertGameComment).not.toHaveBeenCalled();
  });

  it('stores nothing for a reply either, even to a live comment on that game', async () => {
    mockGetGameCommentParent.mockResolvedValue({ gameId: GAME_ID, ply: 3, authorId: OWNER });

    expect(
      await addGameCommentAction({ gameId: GAME_ID, ply: null, parentId: COMMENT_ID, body: 'hi' })
    ).toEqual({ success: false, error: 'not_found' });
    expect(mockInsertGameComment).not.toHaveBeenCalled();
  });
});

describe('editGameCommentAction body validation', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: CALLER } });
    mockGetGameCommentAuthorId.mockResolvedValue(CALLER);
    mockEditGameComment.mockResolvedValue({ updatedAt: new Date('2026-07-30T00:00:00Z') });
  });

  it('rejects a body whose trimmed length exceeds MAX_CONTENT_LENGTH as invalid_body', async () => {
    const result = await editGameCommentAction(COMMENT_ID, 'a'.repeat(MAX_CONTENT_LENGTH + 1));

    expect(result).toEqual({ success: false, error: 'invalid_body' });
    expect(mockEditGameComment).not.toHaveBeenCalled();
  });

  it('accepts 1998 characters followed by five spaces and stores the trimmed body', async () => {
    const body = 'a'.repeat(1998);
    const result = await editGameCommentAction(COMMENT_ID, `${body}     `);

    expect(result).toEqual({ success: true, updatedAt: '2026-07-30T00:00:00.000Z' });
    expect(mockEditGameComment).toHaveBeenCalledWith(COMMENT_ID, body);
  });

  it('rejects an edit that introduces a blocked word with its own code', async () => {
    const result = await editGameCommentAction(COMMENT_ID, 'you retard');

    expect(result).toEqual({ success: false, error: OBJECTIONABLE_CONTENT_ERROR });
    expect(mockEditGameComment).not.toHaveBeenCalled();
  });

  it('refuses an edit from a member who has not accepted the current terms', async () => {
    requireCurrentTermsAcceptance.mockResolvedValueOnce({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });

    expect(await editGameCommentAction(COMMENT_ID, 'hello')).toEqual({
      success: false,
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(mockGetGameCommentAuthorId).not.toHaveBeenCalled();
    expect(mockEditGameComment).not.toHaveBeenCalled();
  });
});

describe('the text check scheduled after a comment is written', () => {
  beforeEach(() => {
    afterCallbacks.length = 0;
    mockCheckGameCommentTextNow.mockReset().mockResolvedValue(undefined);
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: CALLER } });
    mockGetPublicGameAuthorId.mockResolvedValue(OWNER);
    mockInsertGameComment.mockResolvedValue({
      id: COMMENT_ID,
      createdAt: new Date('2026-07-30T00:00:00Z'),
      updatedAt: new Date('2026-07-30T00:00:00Z'),
    });
    mockGetGameCommentAuthorId.mockResolvedValue(CALLER);
    mockEditGameComment.mockResolvedValue({ updatedAt: new Date('2026-07-30T00:00:00Z') });
  });

  async function runAfterCallbacks() {
    for (const callback of afterCallbacks.splice(0)) await callback();
  }

  it('checks a new comment once the response is out', async () => {
    await addGameCommentAction({ gameId: GAME_ID, ply: 2, body: 'hello' });

    expect(mockCheckGameCommentTextNow).not.toHaveBeenCalled();
    await runAfterCallbacks();
    expect(mockCheckGameCommentTextNow).toHaveBeenCalledWith(COMMENT_ID);
  });

  it('checks an edited comment again', async () => {
    await editGameCommentAction(COMMENT_ID, 'hello again');

    await runAfterCallbacks();
    expect(mockCheckGameCommentTextNow).toHaveBeenCalledWith(COMMENT_ID);
  });

  it('schedules nothing for a refused comment', async () => {
    await addGameCommentAction({ gameId: GAME_ID, ply: null, body: 'you retard' });

    expect(afterCallbacks).toHaveLength(0);
  });
});
