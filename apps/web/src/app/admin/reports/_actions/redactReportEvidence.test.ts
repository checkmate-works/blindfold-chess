import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { redactReportEvidence } from './redactReportEvidence';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  claim: vi.fn(),
  transaction: vi.fn(),
  update: vi.fn(),
  set: vi.fn(),
  where: vi.fn(),
  returning: vi.fn(),
  audit: vi.fn(),
}));
vi.mock('@/lib/db', async () => ({
  ...(await import('@/lib/db/schema')),
  db: { transaction: mocks.transaction },
}));
vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/moderation/reports/resolution-claim', () => ({
  withReportResolutionClaim: mocks.claim,
}));
vi.mock('@/lib/moderation/audit', () => ({ logModerationAction: mocks.audit }));
vi.mock('@/lib/security/client-ip');
vi.mock('@/lib/server-action-error', () => ({
  handleAdminActionError: (_error: unknown, _context: string, error: string) => ({ error }),
}));
const targetId = '00000000-0000-4000-8000-0000000000AA';
const reportId = '00000000-0000-4000-8000-000000000001';
const input = {
  targetType: 'user',
  targetId,
  reportIds: [reportId],
  reason: 'No longer necessary',
};
const tx = { update: mocks.update };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: 'admin' });
  mocks.claim.mockImplementation((_key, work) => work());
  mocks.transaction.mockImplementation((work) => work(tx));
  mocks.update.mockReturnValue({ set: mocks.set });
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.where.mockReturnValue({ returning: mocks.returning });
  mocks.returning.mockResolvedValue([{ id: reportId }]);
  mocks.audit.mockResolvedValue(undefined);
});
describe('redactReportEvidence', () => {
  it('requires admin authorization before acquiring a claim or writing', async () => {
    mocks.requireAdmin.mockResolvedValue({ error: 'unauthorized' });
    expect(await redactReportEvidence(input)).toEqual({ error: 'unauthorized' });
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('requires a reason and valid IDs', async () => {
    expect(await redactReportEvidence({ ...input, reason: ' ' })).toEqual({
      error: 'reasonRequired',
    });
    expect(await redactReportEvidence({ ...input, reportIds: [] })).toEqual({
      error: 'invalidReportTarget',
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('does not erase while another operation owns this target', async () => {
    mocks.claim.mockResolvedValue({ error: 'reportResolutionBusy' });
    expect(await redactReportEvidence(input)).toEqual({ error: 'reportResolutionBusy' });
    expect(mocks.claim).toHaveBeenCalledWith(
      `user:${targetId.toLowerCase()}`,
      expect.any(Function)
    );
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it('scopes erasure to reviewed IDs and target, and audits only IDs in the same transaction', async () => {
    expect(await redactReportEvidence(input)).toEqual({ success: true });
    const set = mocks.set.mock.calls[0][0];
    expect(set).toEqual({
      details: null,
      contentSnapshot: {
        title: null,
        body: null,
        attachments: [],
        context: { evidenceRedactedAt: expect.any(String) },
      },
    });
    const query = new PgDialect().sqlToQuery(mocks.where.mock.calls[0][0]);
    expect(query.sql).toContain('"target_type"');
    expect(query.sql).toContain('"target_id"');
    expect(query.sql).toContain('"id" in');
    expect(query.params).toEqual(['user', targetId, reportId]);
    expect(mocks.audit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'redact_report',
        metadata: { reportIds: [reportId] },
      })
    );
  });
  it('does not claim success if the transactional audit fails', async () => {
    mocks.audit.mockRejectedValue(new Error('write failed'));
    expect(await redactReportEvidence(input)).toEqual({ error: 'failedToRedactEvidence' });
  });
});
