import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getClientIp } from '@/lib/security/client-ip';

import { resolveReportedTarget } from './resolveReportedTarget';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  loadReportTargetForAdmin: vi.fn(),
  withReportResolutionClaim: vi.fn(),
  getOpenReportSummary: vi.fn(),
  recordReportResolution: vi.fn(),
  getLivePositionType: vi.fn(),
  deletePostAdmin: vi.fn(),
  deleteGameCommentAdmin: vi.fn(),
  deleteGameAdmin: vi.fn(),
  removeChunkEditRequestAdmin: vi.fn(),
  removePositionEditRequestAdmin: vi.fn(),
  removeMemberArticleByModerator: vi.fn(),
  deleteChunk: vi.fn(),
  deletePosition: vi.fn(),
  deletePuzzle: vi.fn(),
  banUser: vi.fn(),
  resetProfileContentAdmin: vi.fn(),
}));

vi.mock('@/lib/moderation/reports/targets', () => ({
  loadReportTargetForAdmin: mocks.loadReportTargetForAdmin,
}));
vi.mock('@/lib/moderation/reports/resolution-claim', () => ({
  withReportResolutionClaim: mocks.withReportResolutionClaim,
}));
vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/moderation/reports/resolve', () => ({
  getOpenReportSummary: mocks.getOpenReportSummary,
  recordReportResolution: mocks.recordReportResolution,
  getLivePositionType: mocks.getLivePositionType,
}));
vi.mock('../../users/_actions/deletePostAdmin', () => ({ deletePostAdmin: mocks.deletePostAdmin }));
vi.mock('../../users/_actions/banUser', () => ({ banUser: mocks.banUser }));
vi.mock('../../chunks/_actions/deleteChunk', () => ({ deleteChunk: mocks.deleteChunk }));
vi.mock('../../positions/memory/_actions/deletePosition', () => ({
  deletePosition: mocks.deletePosition,
}));
vi.mock('../../positions/puzzle/_actions/deletePuzzle', () => ({
  deletePuzzle: mocks.deletePuzzle,
}));
vi.mock('./deleteGameAdmin', () => ({ deleteGameAdmin: mocks.deleteGameAdmin }));
vi.mock('@/lib/articles/member-article-mutations', () => ({
  removeMemberArticleByModerator: mocks.removeMemberArticleByModerator,
}));
vi.mock('./removePositionEditRequestAdmin', () => ({
  removePositionEditRequestAdmin: mocks.removePositionEditRequestAdmin,
}));
vi.mock('./removeChunkEditRequestAdmin', () => ({
  removeChunkEditRequestAdmin: mocks.removeChunkEditRequestAdmin,
}));
vi.mock('./deleteGameCommentAdmin', () => ({
  deleteGameCommentAdmin: mocks.deleteGameCommentAdmin,
}));
vi.mock('./resetProfileContentAdmin', () => ({
  resetProfileContentAdmin: mocks.resetProfileContentAdmin,
}));
vi.mock('@/lib/security/client-ip');
vi.mock('@/lib/server-action-error', () => ({
  handleAdminActionError: (_error: unknown, _context: string, message: string) => ({
    error: message,
  }),
}));

const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000b1';
const TARGET_ID = '00000000-0000-4000-8000-0000000000c1';
const REPORT_IDS = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const HASH = 'a'.repeat(64);
const REASON = 'Harassment of another member';

const ok = { success: true } as const;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.withReportResolutionClaim.mockImplementation((_key, work) => work());
  mocks.loadReportTargetForAdmin.mockResolvedValue({ contentHash: HASH });
  mocks.requireAdmin.mockResolvedValue({ userId: ADMIN_ID });
  mocks.getOpenReportSummary.mockResolvedValue({
    reportIds: REPORT_IDS,
    hasOpenReports: true,
    authorId: AUTHOR_ID,
  });
  mocks.recordReportResolution.mockResolvedValue(['report-1', 'report-2']);
  for (const action of [
    mocks.deletePostAdmin,
    mocks.deleteGameCommentAdmin,
    mocks.deleteGameAdmin,
    mocks.removeChunkEditRequestAdmin,
    mocks.removePositionEditRequestAdmin,
    mocks.deleteChunk,
    mocks.deletePosition,
    mocks.deletePuzzle,
    mocks.banUser,
    mocks.resetProfileContentAdmin,
  ]) {
    action.mockResolvedValue(ok);
  }
  mocks.removeMemberArticleByModerator.mockResolvedValue({ ok: true, slug: 'my-article' });
});

function resolve(
  targetType: string,
  resolution: Parameters<typeof resolveReportedTarget>[0]['resolution'],
  extra: { alsoBanAuthor?: boolean; targetId?: string } = {}
) {
  return resolveReportedTarget({
    reportIds: REPORT_IDS,
    expectedContentHash: HASH,
    targetType,
    targetId: extra.targetId ?? TARGET_ID,
    resolution,
    alsoBanAuthor: extra.alsoBanAuthor,
    reason: REASON,
  });
}

function expectClosedAs(resolution: string, targetType: string, targetId = TARGET_ID) {
  expect(mocks.recordReportResolution).toHaveBeenCalledWith(
    expect.objectContaining({ targetType, targetId, resolution, actorId: ADMIN_ID, reason: REASON })
  );
}

describe('resolveReportedTarget: the five resolutions', () => {
  it('remove deletes the content through its admin action, then closes the reports', async () => {
    const result = await resolve('topic_post', 'remove');

    expect(result).toEqual(ok);
    expect(mocks.deletePostAdmin).toHaveBeenCalledWith(TARGET_ID, REASON);
    expectClosedAs('remove', 'topic_post');
    expect(mocks.banUser).not.toHaveBeenCalled();
  });

  it('remove with alsoBanAuthor bans the recorded author after closing the reports', async () => {
    const result = await resolve('game_comment', 'remove', { alsoBanAuthor: true });

    expect(result).toEqual(ok);
    expect(mocks.deleteGameCommentAdmin).toHaveBeenCalledWith(TARGET_ID, REASON);
    expect(mocks.banUser).toHaveBeenCalledWith(AUTHOR_ID, REASON);
    expect(mocks.recordReportResolution.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.banUser.mock.invocationCallOrder[0]
    );
  });

  it('reset_profile resets the reported user and can ban them too', async () => {
    const result = await resolve('user', 'reset_profile', { alsoBanAuthor: true });

    expect(result).toEqual(ok);
    expect(mocks.resetProfileContentAdmin).toHaveBeenCalledWith(TARGET_ID, REASON);
    expectClosedAs('reset_profile', 'user');
    expect(mocks.banUser).toHaveBeenCalledWith(TARGET_ID, REASON);
  });

  it('ban bans the content author and closes the reports', async () => {
    const result = await resolve('chunk', 'ban');

    expect(result).toEqual(ok);
    expect(mocks.banUser).toHaveBeenCalledWith(AUTHOR_ID, REASON);
    expect(mocks.deleteChunk).not.toHaveBeenCalled();
    expectClosedAs('ban', 'chunk');
  });

  it('ban on a user report bans that user', async () => {
    await resolve('user', 'ban');

    expect(mocks.banUser).toHaveBeenCalledWith(TARGET_ID, REASON);
  });

  it('handled closes the reports without removing anything', async () => {
    const result = await resolve('topic_post', 'handled');

    expect(result).toEqual(ok);
    expect(mocks.deletePostAdmin).not.toHaveBeenCalled();
    expect(mocks.banUser).not.toHaveBeenCalled();
    expectClosedAs('handled', 'topic_post');
  });

  it('dismiss closes the reports as dismissed without removing anything', async () => {
    const result = await resolve('position', 'dismiss');

    expect(result).toEqual(ok);
    expect(mocks.deletePosition).not.toHaveBeenCalled();
    expect(mocks.deletePuzzle).not.toHaveBeenCalled();
    expectClosedAs('dismiss', 'position');
  });
});

describe('resolveReportedTarget: removal by content type', () => {
  it('removes a memory position with the memory delete and a puzzle with the puzzle delete', async () => {
    mocks.getLivePositionType.mockResolvedValueOnce('memory').mockResolvedValueOnce('puzzle');

    await resolve('position', 'remove');
    await resolve('position', 'remove');

    expect(mocks.deletePosition).toHaveBeenCalledWith(TARGET_ID);
    expect(mocks.deletePuzzle).toHaveBeenCalledWith(TARGET_ID);
  });

  it('takes a reported published game down with the admin game delete, then closes the reports', async () => {
    expect(await resolve('game', 'remove')).toEqual(ok);

    expect(mocks.deleteGameAdmin).toHaveBeenCalledWith(TARGET_ID, REASON);
    expectClosedAs('remove', 'game');
  });

  it('removes a reported chunk edit request alone, then closes the reports', async () => {
    expect(await resolve('chunk_edit_request', 'remove')).toEqual(ok);

    expect(mocks.removeChunkEditRequestAdmin).toHaveBeenCalledWith(TARGET_ID, REASON);
    expect(mocks.deleteChunk).not.toHaveBeenCalled();
    expect(mocks.banUser).not.toHaveBeenCalled();
    expectClosedAs('remove', 'chunk_edit_request');
  });

  it('removes a reported problem edit request alone, leaving the problem, then closes the reports', async () => {
    expect(await resolve('position_edit_request', 'remove')).toEqual(ok);

    expect(mocks.removePositionEditRequestAdmin).toHaveBeenCalledWith(TARGET_ID, REASON);
    expect(mocks.deletePosition).not.toHaveBeenCalled();
    expect(mocks.deletePuzzle).not.toHaveBeenCalled();
    expect(mocks.banUser).not.toHaveBeenCalled();
    expectClosedAs('remove', 'position_edit_request');
  });

  it('leaves the reports on a game open when it could not be taken down', async () => {
    mocks.deleteGameAdmin.mockResolvedValue({ error: 'removalFailed' });

    expect(await resolve('game', 'remove')).toEqual({ error: 'removalFailed' });
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
  });

  it('takes a reported member article down as the acting admin, with the reason and address for its audit row', async () => {
    vi.mocked(getClientIp).mockResolvedValue('203.0.113.7');

    expect(await resolve('article', 'remove')).toEqual(ok);

    expect(mocks.removeMemberArticleByModerator).toHaveBeenCalledWith({
      articleId: TARGET_ID,
      actorId: ADMIN_ID,
      reason: REASON,
      ipAddress: '203.0.113.7',
    });
    expectClosedAs('remove', 'article');
  });

  it('leaves the reports on an article open when it is no longer there to remove', async () => {
    mocks.removeMemberArticleByModerator.mockResolvedValue({ ok: false, error: 'notFound' });

    expect(await resolve('article', 'remove')).toEqual({ error: 'removalFailed' });
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
  });

  it('rejects removing a position type that has no admin delete', async () => {
    mocks.getLivePositionType.mockResolvedValue('sequence');

    expect(await resolve('position', 'remove')).toEqual({ error: 'invalidResolution' });
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
  });

  it('maps a removal that answers with prose to removalFailed and leaves the reports open', async () => {
    mocks.deleteChunk.mockResolvedValue({ error: 'Chunk not found' });

    expect(await resolve('chunk', 'remove')).toEqual({ error: 'removalFailed' });
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
  });
});

describe('resolveReportedTarget: rejected before anything changes', () => {
  it('does not apply a remedy when a different moderator owns the target', async () => {
    mocks.withReportResolutionClaim.mockResolvedValue({ error: 'reportResolutionBusy' });
    expect(await resolve('topic_post', 'remove')).toEqual({ error: 'reportResolutionBusy' });
    expect(mocks.deletePostAdmin).not.toHaveBeenCalled();
  });
  it('requires a fresh review when the open report set changes', async () => {
    mocks.getOpenReportSummary.mockResolvedValue({
      hasOpenReports: true,
      authorId: AUTHOR_ID,
      reportIds: [REPORT_IDS[0]],
    });
    expect(await resolve('topic_post', 'remove')).toEqual({ error: 'reportReviewChanged' });
    expect(mocks.deletePostAdmin).not.toHaveBeenCalled();
  });
  it('requires a fresh review when the content changes', async () => {
    mocks.loadReportTargetForAdmin.mockResolvedValue({ contentHash: 'b'.repeat(64) });
    expect(await resolve('topic_post', 'remove')).toEqual({ error: 'reportReviewChanged' });
    expect(mocks.deletePostAdmin).not.toHaveBeenCalled();
  });

  it('rejects remove on a user report', async () => {
    expect(await resolve('user', 'remove')).toEqual({ error: 'invalidResolution' });
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
    expect(mocks.banUser).not.toHaveBeenCalled();
  });

  it('rejects reset_profile on anything but a user report', async () => {
    expect(await resolve('topic_post', 'reset_profile')).toEqual({ error: 'invalidResolution' });
    expect(mocks.resetProfileContentAdmin).not.toHaveBeenCalled();
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
  });

  it('rejects ban when the reports recorded no author', async () => {
    mocks.getOpenReportSummary.mockResolvedValue({
      reportIds: REPORT_IDS,
      hasOpenReports: true,
      authorId: null,
    });

    expect(await resolve('topic_post', 'ban')).toEqual({ error: 'invalidResolution' });
    expect(mocks.banUser).not.toHaveBeenCalled();
  });

  it('answers noOpenReports when the target has no open reports', async () => {
    mocks.getOpenReportSummary.mockResolvedValue({ hasOpenReports: false, authorId: null });

    expect(await resolve('topic_post', 'remove')).toEqual({ error: 'noOpenReports' });
    expect(mocks.deletePostAdmin).not.toHaveBeenCalled();
  });

  it('answers noOpenReports when another moderator closed them first and nothing was done here', async () => {
    mocks.recordReportResolution.mockResolvedValue([]);

    expect(await resolve('topic_post', 'dismiss')).toEqual({ error: 'noOpenReports' });
  });

  it('rejects an unknown target type or a non-uuid id', async () => {
    expect(await resolve('repertoire', 'dismiss')).toEqual({ error: 'invalidReportTarget' });
    expect(await resolve('topic_post', 'dismiss', { targetId: 'not-a-uuid' })).toEqual({
      error: 'invalidReportTarget',
    });
    expect(mocks.getOpenReportSummary).not.toHaveBeenCalled();
  });

  it('requires a reason', async () => {
    const result = await resolveReportedTarget({
      reportIds: REPORT_IDS,
      expectedContentHash: HASH,
      targetType: 'topic_post',
      targetId: TARGET_ID,
      resolution: 'dismiss',
      reason: '   ',
    });

    expect(result).toEqual({ error: 'reasonRequired' });
  });

  it('returns unauthorized for a non-admin', async () => {
    mocks.requireAdmin.mockResolvedValue({ error: 'unauthorized' });

    expect(await resolve('topic_post', 'dismiss')).toEqual({ error: 'unauthorized' });
    expect(mocks.getOpenReportSummary).not.toHaveBeenCalled();
  });
});

describe('resolveReportedTarget: failures part-way through', () => {
  it('answers removedButReportsNotClosed when the content was removed but closing failed', async () => {
    mocks.recordReportResolution.mockRejectedValue(new Error('connection reset'));

    expect(await resolve('topic_post', 'remove', { alsoBanAuthor: true })).toEqual({
      error: 'removedButReportsNotClosed',
    });
    expect(mocks.deletePostAdmin).toHaveBeenCalled();
    expect(mocks.banUser).not.toHaveBeenCalled();
  });

  it('answers resolvedButBanFailed when the reports closed but the follow-up ban failed', async () => {
    mocks.banUser.mockResolvedValue({ error: 'failedToBan' });

    expect(await resolve('topic_post', 'remove', { alsoBanAuthor: true })).toEqual({
      error: 'resolvedButBanFailed',
    });
    expect(mocks.recordReportResolution).toHaveBeenCalled();
  });

  it('closes the reports and passes the subscription warning through when only Stripe failed', async () => {
    mocks.banUser.mockResolvedValue({ error: 'bannedButSubscriptionNotCanceled' });

    expect(await resolve('user', 'ban')).toEqual({ error: 'bannedButSubscriptionNotCanceled' });
    expectClosedAs('ban', 'user');
  });

  it('leaves the reports open when the ban itself fails', async () => {
    mocks.banUser.mockResolvedValue({ error: 'failedToBan' });

    expect(await resolve('user', 'ban')).toEqual({ error: 'failedToBan' });
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
  });

  it('leaves the reports open when the avatar could not be cleared, so the reset can be retried', async () => {
    mocks.resetProfileContentAdmin.mockResolvedValue({ error: 'avatarNotCleared' });

    expect(await resolve('user', 'reset_profile')).toEqual({ error: 'avatarNotCleared' });
    expect(mocks.recordReportResolution).not.toHaveBeenCalled();
  });
});
