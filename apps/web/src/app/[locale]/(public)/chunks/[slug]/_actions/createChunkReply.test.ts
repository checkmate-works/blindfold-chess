import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formDataOf } from '@/lib/__test-support__/form-data';
import { mockSignedInUser } from '@/lib/supabase/__test-support__/signed-in-user';
import { logActivityEvent } from '@/lib/users/activity-log';

import {
  generatedReplyId,
  otherUserId,
  testSlug,
  testUserId,
  validPostId,
} from '@/app/[locale]/(public)/chunks/_lib/__test-support__/chunk-post-db-mock';

import { createChunkReply } from './createChunkReply';

const mockSelectFromWhere = vi.fn();
const mockSelectProfile = vi.fn();
const mockInsertReturning = vi.fn();
const mockInsertValues = vi.fn();
const mockGetChunkBySlug = vi.fn();

// Terms acceptance defaults to accepted; the refusal is covered where the
// gate lives (createPost / createReply / the attach actions).
vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/moderation/block');

vi.mock('@/lib/users/activity-log');

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/db', async () => {
  const { topicReplyDbMock } = await import('@/lib/db/__test-support__/topic-reply-db-mock');

  return topicReplyDbMock(() => ({
    selectFromWhere: mockSelectFromWhere,
    selectProfile: mockSelectProfile,
    insertValues: mockInsertValues,
    insertReturning: mockInsertReturning,
  }));
});

vi.mock('@/lib/moderation/ban');

vi.mock('@/lib/security/rate-limit');

vi.mock('next/navigation');

vi.mock('@/lib/chunks/queries', () => ({
  getChunkBySlug: (slug: string) => mockGetChunkBySlug(slug),
}));

function makeFormData(content: string): FormData {
  return formDataOf({ content });
}

describe('createChunkReply', () => {
  beforeEach(() => {
    mockGetChunkBySlug.mockResolvedValue({ id: 'chunk-1', slug: testSlug });
    mockSignedInUser(testUserId);
    mockSelectProfile.mockResolvedValue([{ id: testUserId }]);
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
  });

  it('returns error when chunk slug does not exist', async () => {
    mockGetChunkBySlug.mockResolvedValue(null);

    const result = await createChunkReply(
      'en',
      'no-such-chunk',
      validPostId,
      {},
      makeFormData('hi')
    );
    expect(result).toEqual({ error: 'Invalid chunk' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('inserts reply with topicType=chunk and topicKey=slug', async () => {
    await expect(
      createChunkReply('en', testSlug, validPostId, {}, makeFormData('a reply'))
    ).rejects.toThrow('NEXT_REDIRECT');

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        topicType: 'chunk',
        topicKey: testSlug,
        content: 'a reply',
      })
    );
  });

  // The comment tree only mounts under ?tab=comments: without the param a
  // chunk with linked positions opens on Positions and the reply's anchor has
  // no target.
  it('redirects to the Comments tab anchored at the new reply', async () => {
    await expect(
      createChunkReply('ja', testSlug, validPostId, {}, makeFormData('hi'))
    ).rejects.toThrow('NEXT_REDIRECT');

    expect(vi.mocked(redirect)).toHaveBeenCalledWith(
      `/ja/chunks/${testSlug}?tab=comments&toast=post_created#post-${generatedReplyId}`
    );
  });

  // No revalidation: the redirect above already lands on the (dynamic) chunk
  // page, which re-queries and shows the new reply.
  it('does not revalidate any path', async () => {
    await expect(
      createChunkReply('en', testSlug, validPostId, {}, makeFormData('hi'))
    ).rejects.toThrow('NEXT_REDIRECT');

    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('does not write an activity-log row (the topic_post reply row is the record)', async () => {
    await expect(
      createChunkReply('en', testSlug, validPostId, {}, makeFormData('hi'))
    ).rejects.toThrow('NEXT_REDIRECT');

    expect(logActivityEvent).not.toHaveBeenCalled();
  });

  it('returns postNotFound when the parent post is soft-deleted', async () => {
    // The shared createReplyBase WHERE clause includes `deletedAt IS NULL`,
    // so a soft-deleted parent must surface as 'postNotFound' to the caller.
    mockSelectFromWhere.mockReturnValue([]);

    const result = await createChunkReply('en', testSlug, validPostId, {}, makeFormData('hi'));
    expect(result).toEqual({ error: 'postNotFound' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('returns profileRequired when the signed-in user has no profiles row', async () => {
    mockSelectProfile.mockResolvedValue([]);

    const result = await createChunkReply('en', testSlug, validPostId, {}, makeFormData('hi'));
    expect(result).toEqual({ error: 'profileRequired' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('rejects an invalid (non-UUID) postId before touching the DB', async () => {
    const result = await createChunkReply('en', testSlug, 'not-a-uuid', {}, makeFormData('hi'));
    expect(result).toEqual({ error: 'invalidPostId' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });
});
