import { beforeEach, describe, expect, it, vi } from 'vitest';

import { whereThenReturning } from '@/lib/db/__test-support__/query-chain';

import { removeProblemRevisionAdmin } from './removeProblemRevisionAdmin';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  deleteWhere: vi.fn(),
  logModerationAction: vi.fn(),
}));

vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/security/client-ip');
vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  const tx = { delete: () => ({ where: whereThenReturning(mocks.deleteWhere) }) };
  return {
    positionContentRevisions: (await actualDbSchema()).positionContentRevisions,
    db: { transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) },
  };
});
vi.mock('@/lib/moderation/audit', () => ({ logModerationAction: mocks.logModerationAction }));

const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const EDITOR_ID = '00000000-0000-4000-8000-0000000000b1';
const REVISION_ID = '00000000-0000-4000-8000-0000000000c1';
const POSITION_ID = '00000000-0000-4000-8000-0000000000d1';
const CHANGES = { title: { from: 'rude title', to: 'fine title' } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: ADMIN_ID });
  mocks.deleteWhere.mockReturnValue([
    {
      positionId: POSITION_ID,
      editorId: EDITOR_ID,
      changes: CHANGES,
      createdAt: new Date('2030-01-01T00:00:00Z'),
    },
  ]);
});

describe('removeProblemRevisionAdmin', () => {
  it('deletes the edit and logs the whole of what it held', async () => {
    expect(await removeProblemRevisionAdmin(REVISION_ID, '  Harassment  ')).toEqual({
      success: true,
    });

    expect(mocks.deleteWhere).toHaveBeenCalledOnce();
    expect(mocks.logModerationAction).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      actorId: ADMIN_ID,
      action: 'remove_problem_revision',
      targetType: 'problem_revision',
      targetId: REVISION_ID,
      reason: 'Harassment',
      metadata: {
        positionId: POSITION_ID,
        editorId: EDITOR_ID,
        changes: CHANGES,
        editedAt: '2030-01-01T00:00:00.000Z',
      },
      ipAddress: expect.anything(),
    });
  });

  it('answers removalFailed for an edit that is already gone, logging nothing', async () => {
    mocks.deleteWhere.mockReturnValue([]);

    expect(await removeProblemRevisionAdmin(REVISION_ID, 'Spam')).toEqual({
      error: 'removalFailed',
    });
    expect(mocks.logModerationAction).not.toHaveBeenCalled();
  });

  it.each([
    ['without a reason', REVISION_ID, ' ', 'reasonRequired'],
    ['for an id that is not a UUID', 'x', 'Spam', 'removalFailed'],
  ])('deletes nothing %s', async (_name, id, reason, error) => {
    expect(await removeProblemRevisionAdmin(id, reason)).toEqual({ error });
    expect(mocks.deleteWhere).not.toHaveBeenCalled();
  });

  it('deletes nothing for a non-admin', async () => {
    mocks.requireAdmin.mockResolvedValue({ error: 'unauthorized' });

    expect(await removeProblemRevisionAdmin(REVISION_ID, 'Spam')).toEqual({
      error: 'unauthorized',
    });
    expect(mocks.deleteWhere).not.toHaveBeenCalled();
  });
});
