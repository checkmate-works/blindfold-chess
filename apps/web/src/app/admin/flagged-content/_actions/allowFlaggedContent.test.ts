import { beforeEach, describe, expect, it, vi } from 'vitest';

import { allowFlaggedContent } from './allowFlaggedContent';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  markFlaggedContentPassed: vi.fn(),
  logModerationAction: vi.fn(),
  expireLeaderboards: vi.fn(),
  tx: { name: 'tx' },
}));

vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/security/client-ip');
vi.mock('@/lib/db', () => ({
  db: { transaction: (fn: (tx: unknown) => Promise<unknown>) => fn(mocks.tx) },
}));
vi.mock('@/lib/cache-expire', () => ({ expireLeaderboards: mocks.expireLeaderboards }));
vi.mock('@/lib/moderation/flagged-content/allow', () => ({
  markFlaggedContentPassed: mocks.markFlaggedContentPassed,
}));
vi.mock('@/lib/moderation/audit', () => ({ logModerationAction: mocks.logModerationAction }));
vi.mock('@/lib/content/text-check', () => ({ checkText: vi.fn() }));
vi.mock('@/lib/sentry/capture-error');
vi.mock('@sentry/nextjs');

const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000b1';
const ITEM_ID = '00000000-0000-4000-8000-0000000000c1';
const INPUT = { kind: 'post', id: ITEM_ID, version: 'hash', reason: ' Chess slang ' } as const;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: ADMIN_ID });
  mocks.markFlaggedContentPassed.mockResolvedValue({
    authorId: AUTHOR_ID,
    text: 'kill the king',
    imageUrl: null,
    reasons: ['INSULTS'],
  });
});

describe('allowFlaggedContent', () => {
  it('clears the verdict the moderator saw and logs the content and its reasons in the same transaction', async () => {
    expect(await allowFlaggedContent(INPUT)).toEqual({ success: true });

    expect(mocks.markFlaggedContentPassed).toHaveBeenCalledWith(mocks.tx, {
      kind: 'post',
      id: ITEM_ID,
      version: 'hash',
    });
    expect(mocks.logModerationAction).toHaveBeenCalledExactlyOnceWith(
      mocks.tx,
      expect.objectContaining({
        actorId: ADMIN_ID,
        action: 'allow_flagged_content',
        targetType: 'topic_post',
        targetId: ITEM_ID,
        reason: 'Chess slang',
        metadata: {
          kind: 'post',
          reasons: ['INSULTS'],
          authorId: AUTHOR_ID,
          text: 'kill the king',
        },
      })
    );
    expect(mocks.expireLeaderboards).not.toHaveBeenCalled();
  });

  it.each([
    ['bio', 'user'],
    ['game', 'game'],
    ['game_comment', 'game_comment'],
    ['chunk', 'chunk'],
    ['chunk_edit_request', 'chunk_edit_request'],
    ['problem', 'position'],
    ['problem_revision', 'problem_revision'],
    ['position_edit_request', 'position_edit_request'],
    ['article', 'article'],
  ] as const)('logs a %s as a %s', async (kind, targetType) => {
    await allowFlaggedContent({ ...INPUT, kind });
    expect(mocks.logModerationAction.mock.calls[0]![1]).toMatchObject({ targetType });
  });

  it('logs the URL of an avatar and refreshes the leaderboards it now appears on', async () => {
    mocks.markFlaggedContentPassed.mockResolvedValue({
      authorId: ITEM_ID,
      text: null,
      imageUrl: 'https://example.test/a.webp',
      reasons: null,
    });

    expect(await allowFlaggedContent({ ...INPUT, kind: 'avatar' })).toEqual({ success: true });

    expect(mocks.logModerationAction.mock.calls[0]![1]).toMatchObject({
      targetType: 'user',
      metadata: {
        kind: 'avatar',
        reasons: null,
        authorId: ITEM_ID,
        avatarUrl: 'https://example.test/a.webp',
      },
    });
    expect(mocks.expireLeaderboards).toHaveBeenCalledOnce();
  });

  it('logs the start of a long article with the hash of the whole text, not the whole article', async () => {
    mocks.markFlaggedContentPassed.mockResolvedValue({
      authorId: AUTHOR_ID,
      text: 'a'.repeat(50_000),
      imageUrl: null,
      reasons: ['HATE'],
    });

    await allowFlaggedContent({ ...INPUT, kind: 'article' });

    expect(mocks.logModerationAction.mock.calls[0]![1].metadata).toEqual({
      kind: 'article',
      reasons: ['HATE'],
      authorId: AUTHOR_ID,
      text: 'a'.repeat(5_000),
      textTruncated: true,
      textHash: 'hash',
    });
  });

  it('logs the start of a long edit of a problem, which its target id identifies without a hash', async () => {
    mocks.markFlaggedContentPassed.mockResolvedValue({
      authorId: AUTHOR_ID,
      text: 'a'.repeat(10_000),
      imageUrl: null,
      reasons: ['HATE'],
    });

    await allowFlaggedContent({ ...INPUT, kind: 'problem_revision', version: ITEM_ID });

    expect(mocks.logModerationAction.mock.calls[0]![1]).toMatchObject({ targetId: ITEM_ID });
    expect(mocks.logModerationAction.mock.calls[0]![1].metadata).toEqual({
      kind: 'problem_revision',
      reasons: ['HATE'],
      authorId: AUTHOR_ID,
      text: 'a'.repeat(5_000),
      textTruncated: true,
    });
  });

  it('answers flaggedContentChanged, logging nothing, when the item is no longer the one that was read', async () => {
    mocks.markFlaggedContentPassed.mockResolvedValue(null);

    expect(await allowFlaggedContent({ ...INPUT, kind: 'avatar' })).toEqual({
      error: 'flaggedContentChanged',
    });
    expect(mocks.logModerationAction).not.toHaveBeenCalled();
    expect(mocks.expireLeaderboards).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown kind', { kind: 'toString' as 'post' }],
    ['an id that is not a UUID', { id: 'x' }],
  ])('answers flaggedContentChanged for %s without querying', async (_name, override) => {
    expect(await allowFlaggedContent({ ...INPUT, ...override })).toEqual({
      error: 'flaggedContentChanged',
    });
    expect(mocks.markFlaggedContentPassed).not.toHaveBeenCalled();
  });

  it('fails without the member text that a database error quotes', async () => {
    mocks.logModerationAction.mockRejectedValue(
      new Error('Failed query: insert ... params: kill the king')
    );

    const error = await allowFlaggedContent(INPUT).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(ITEM_ID);
    expect((error as Error).message).not.toContain('kill the king');
    expect((error as Error).cause).toBeUndefined();
  });

  it.each([
    [' ', 'reasonRequired'],
    ['x'.repeat(1001), 'reasonTooLong'],
  ])('refuses the reason %#', async (reason, error) => {
    expect(await allowFlaggedContent({ ...INPUT, reason })).toEqual({ error });
    expect(mocks.markFlaggedContentPassed).not.toHaveBeenCalled();
  });

  it('returns unauthorized for a non-admin', async () => {
    mocks.requireAdmin.mockResolvedValue({ error: 'unauthorized' });

    expect(await allowFlaggedContent(INPUT)).toEqual({ error: 'unauthorized' });
    expect(mocks.markFlaggedContentPassed).not.toHaveBeenCalled();
  });
});
