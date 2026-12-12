import { redirect } from 'next/navigation';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formDataOf } from '@/lib/__test-support__/form-data';
import { mockSignedInUser } from '@/lib/supabase/__test-support__/signed-in-user';

import {
  generatedReplyId,
  otherUserId,
  testSlug,
  testUserId,
  validPostId,
} from '@/app/[locale]/(public)/chunks/_lib/__test-support__/chunk-post-db-mock';

import { createChunkReplyWithFenAttachment } from './createChunkReplyWithFenAttachment';

/**
 * Integration test for the chunks list-page reply FEN-attachment surface.
 * Mirrors `createChunkPostWithFenAttachment.test.ts` for the reply
 * flavour — the underlying base differs only in calling
 * `createReplyBase` (vs `createPostBase`) so the validation +
 * SQLSTATE-mapping contract should match exactly.
 */

const mockSelectFromWhere = vi.fn();
const mockSelectProfile = vi.fn();
const mockInsertReturning = vi.fn();
const mockInsertValues = vi.fn();
const mockFenInsertValues = vi.fn();
const mockGetChunkBySlug = vi.fn();

// Terms acceptance defaults to accepted; the refusal is covered where the
// gate lives (createPost / createReply / the attach actions).
vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/moderation/block');

vi.mock('@/lib/users/activity-log');

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/db', async () => {
  const { chunkReplyAttachmentDbMock } =
    await import('@/app/[locale]/(public)/chunks/_lib/__test-support__/chunk-post-db-mock');

  return chunkReplyAttachmentDbMock(
    () => ({
      selectFromWhere: mockSelectFromWhere,
      selectProfile: mockSelectProfile,
      insertValues: mockInsertValues,
      insertReturning: mockInsertReturning,
      attachmentInsertValues: mockFenInsertValues,
    }),
    { key: 'postFenAttachments', name: 'post_fen_attachments' }
  );
});

vi.mock('@/lib/moderation/ban');

vi.mock('@/lib/security/rate-limit');

vi.mock('next/navigation');

vi.mock('@/lib/chunks/queries', () => ({
  getChunkBySlug: (slug: string) => mockGetChunkBySlug(slug),
}));

const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function makeFormData(opts: { fen?: string | null; caption?: string | null }): FormData {
  return formDataOf({
    content: 'a thoughtful reply with a FEN',
    attachmentFen: opts.fen,
    attachmentFenCaption: opts.caption,
  });
}

function setupParentPost() {
  mockSelectFromWhere.mockReturnValue([
    {
      id: validPostId,
      userId: otherUserId,
      replyPermission: 'everyone',
      topicType: 'chunk',
      topicKey: testSlug,
    },
  ]);
  mockInsertReturning.mockResolvedValue([{ id: generatedReplyId }]);
}

describe('createChunkReplyWithFenAttachment', () => {
  beforeEach(() => {
    mockGetChunkBySlug.mockResolvedValue({ id: 'chunk-1', slug: testSlug });
    mockSelectProfile.mockResolvedValue([{ id: testUserId }]);
  });

  it('happy path inserts the FEN row keyed on the new reply id and redirects to the Comments tab anchor', async () => {
    mockSignedInUser(testUserId);
    setupParentPost();

    await expect(
      createChunkReplyWithFenAttachment(
        'en',
        testSlug,
        validPostId,
        {},
        makeFormData({ fen: VALID_FEN, caption: 'starting position' })
      )
    ).rejects.toThrow('NEXT_REDIRECT');

    expect(mockFenInsertValues).toHaveBeenCalledTimes(1);
    expect(mockFenInsertValues.mock.calls[0][0]).toMatchObject({
      postId: generatedReplyId,
      fen: VALID_FEN,
      caption: 'starting position',
    });
    expect(vi.mocked(redirect)).toHaveBeenCalledWith(
      `/en/chunks/${testSlug}?tab=comments&toast=post_created#post-${generatedReplyId}`
    );
  });

  it('trims whitespace before validating (Lessons §10)', async () => {
    mockSignedInUser(testUserId);
    setupParentPost();

    const padded = `   ${VALID_FEN}\n\t  `;
    await expect(
      createChunkReplyWithFenAttachment(
        'en',
        testSlug,
        validPostId,
        {},
        makeFormData({ fen: padded })
      )
    ).rejects.toThrow('NEXT_REDIRECT');

    expect(mockFenInsertValues.mock.calls[0][0].fen).toBe(VALID_FEN);
  });

  it('rejects empty FEN with fenRequired before any DB write', async () => {
    mockSignedInUser(testUserId);

    const result = await createChunkReplyWithFenAttachment(
      'en',
      testSlug,
      validPostId,
      {},
      makeFormData({ fen: '   ' })
    );

    expect(result).toEqual({ error: 'postFenAttachment.error.fenRequired' });
    expect(mockInsertValues).not.toHaveBeenCalled();
    expect(mockFenInsertValues).not.toHaveBeenCalled();
  });

  it('returns profileRequired when the signed-in user has no profiles row', async () => {
    mockSignedInUser(testUserId);
    setupParentPost();
    mockSelectProfile.mockResolvedValue([]);

    const result = await createChunkReplyWithFenAttachment(
      'en',
      testSlug,
      validPostId,
      {},
      makeFormData({ fen: VALID_FEN })
    );

    expect(result).toEqual({ error: 'profileRequired' });
    expect(mockInsertValues).not.toHaveBeenCalled();
    expect(mockFenInsertValues).not.toHaveBeenCalled();
  });

  it('rejects structurally invalid FEN with invalidFenStructure', async () => {
    mockSignedInUser(testUserId);

    const result = await createChunkReplyWithFenAttachment(
      'en',
      testSlug,
      validPostId,
      {},
      makeFormData({ fen: 'not a fen' })
    );

    expect(result).toEqual({ error: 'postFenAttachment.error.invalidFenStructure' });
  });

  it('maps PG 23505 (unique_violation) to alreadyAttached', async () => {
    mockSignedInUser(testUserId);
    setupParentPost();

    const err = Object.assign(new Error('duplicate'), { code: '23505' });
    mockInsertReturning.mockImplementationOnce(() => {
      throw err;
    });

    const result = await createChunkReplyWithFenAttachment(
      'en',
      testSlug,
      validPostId,
      {},
      makeFormData({ fen: VALID_FEN })
    );

    expect(result).toEqual({ error: 'postFenAttachment.error.alreadyAttached' });
  });

  it('walks err.cause for PG SQLSTATE codes (canonical extractPgErrorCode contract)', async () => {
    mockSignedInUser(testUserId);
    setupParentPost();

    const inner = Object.assign(new Error('duplicate'), { code: '23505' });
    const wrapped = new Error('Drizzle wrapper');
    (wrapped as Error & { cause?: unknown }).cause = inner;
    mockInsertReturning.mockImplementationOnce(() => {
      throw wrapped;
    });

    const result = await createChunkReplyWithFenAttachment(
      'en',
      testSlug,
      validPostId,
      {},
      makeFormData({ fen: VALID_FEN })
    );

    expect(result).toEqual({ error: 'postFenAttachment.error.alreadyAttached' });
  });
});
