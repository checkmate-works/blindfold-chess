import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MODERATION_REASON_MAX_LENGTH } from '@/lib/moderation/validate-reason';

import { removeMemberArticle } from './removeMemberArticle';

const mockRequireAdmin = vi.fn();
const mockRemoveMemberArticleByModerator = vi.fn();

vi.mock('../../_lib/auth', () => ({
  requireAdmin: () => mockRequireAdmin(),
}));

vi.mock('@/lib/articles/member-article-mutations', () => ({
  removeMemberArticleByModerator: (...args: unknown[]) =>
    mockRemoveMemberArticleByModerator(...args),
}));

vi.mock('@/lib/security/client-ip');

const adminUserId = 'admin-00000000-0000-0000-0000-000000000001';
const articleId = '11111111-1111-4111-8111-111111111111';

describe('removeMemberArticle', () => {
  beforeEach(() => {
    mockRequireAdmin.mockReset();
    mockRemoveMemberArticleByModerator.mockReset();
  });

  it('refuses a caller who is not an admin without touching the article', async () => {
    mockRequireAdmin.mockResolvedValue({ error: 'unauthorized' });

    const result = await removeMemberArticle(articleId, 'Spam');

    expect(result).toEqual({ error: 'unauthorized' });
    expect(mockRemoveMemberArticleByModerator).not.toHaveBeenCalled();
  });

  it.each(['', '   \n\t '])('requires a reason (%j)', async (reason) => {
    mockRequireAdmin.mockResolvedValue({ userId: adminUserId });

    const result = await removeMemberArticle(articleId, reason);

    expect(result).toEqual({ error: 'reasonRequired' });
    expect(mockRemoveMemberArticleByModerator).not.toHaveBeenCalled();
  });

  it('refuses a reason longer than the moderation limit', async () => {
    mockRequireAdmin.mockResolvedValue({ userId: adminUserId });

    const result = await removeMemberArticle(
      articleId,
      'a'.repeat(MODERATION_REASON_MAX_LENGTH + 1)
    );

    expect(result).toEqual({ error: 'reasonTooLong' });
    expect(mockRemoveMemberArticleByModerator).not.toHaveBeenCalled();
  });

  it('takes the article down as the admin, with the trimmed reason and the client IP', async () => {
    mockRequireAdmin.mockResolvedValue({ userId: adminUserId });
    mockRemoveMemberArticleByModerator.mockResolvedValue({ ok: true, slug: 'my-article' });

    const result = await removeMemberArticle(articleId, '  Harassment  ');

    expect(result).toEqual({ success: true });
    expect(mockRemoveMemberArticleByModerator).toHaveBeenCalledWith({
      articleId,
      actorId: adminUserId,
      reason: 'Harassment',
      ipAddress: '127.0.0.1',
    });
  });

  it('answers articleNotFound for an article that is missing, editorial or already removed', async () => {
    mockRequireAdmin.mockResolvedValue({ userId: adminUserId });
    mockRemoveMemberArticleByModerator.mockResolvedValue({ ok: false, error: 'notFound' });

    const result = await removeMemberArticle(articleId, 'Spam');

    expect(result).toEqual({ error: 'articleNotFound' });
  });
});
