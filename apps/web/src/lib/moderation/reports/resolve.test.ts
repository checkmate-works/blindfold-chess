import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { closeOpenReports, recordReportResolution } from './resolve';

const mocks = vi.hoisted(() => ({
  updateSet: vi.fn(),
  where: vi.fn(),
  returning: vi.fn(),
  transaction: vi.fn(),
  logModerationAction: vi.fn(),
  resolveAdminNotification: vi.fn(),
}));

function makeTx() {
  return {
    update: () => ({
      set: (values: unknown) => {
        mocks.updateSet(values);
        return {
          where: (condition: SQL) => {
            mocks.where(condition);
            return { returning: mocks.returning };
          },
        };
      },
    }),
  };
}

vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return {
    ...(await actualDbSchema()),
    db: {
      transaction: async (fn: (tx: ReturnType<typeof makeTx>) => unknown) => {
        mocks.transaction();
        return fn(makeTx());
      },
    },
  };
});
vi.mock('@/lib/admin-notifications/notify', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/admin-notifications/notify')>()),
  resolveAdminNotification: mocks.resolveAdminNotification,
}));
vi.mock('@/lib/moderation/audit', () => ({ logModerationAction: mocks.logModerationAction }));

const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
const TARGET_ID = '00000000-0000-4000-8000-0000000000c1';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.returning.mockResolvedValue([{ id: 'r1' }, { id: 'r2' }]);
});

function record(resolution: Parameters<typeof recordReportResolution>[0]['resolution']) {
  return recordReportResolution({
    reportIds: ['r1', 'r2'],
    targetType: 'topic_post',
    targetId: TARGET_ID,
    resolution,
    actorId: ADMIN_ID,
    reason: 'Spam',
    ipAddress: '203.0.113.1',
  });
}

describe('closeOpenReports', () => {
  it('sets the status and resolver on the open reports and returns their ids', async () => {
    const resolvedAt = new Date('2026-12-06T00:00:00Z');
    const ids = await closeOpenReports(makeTx() as never, {
      reportIds: ['r1', 'r2'],
      targetType: 'chunk',
      targetId: TARGET_ID,
      status: 'dismissed',
      resolvedBy: ADMIN_ID,
      resolvedAt,
    });

    expect(ids).toEqual(['r1', 'r2']);
    const query = new PgDialect().sqlToQuery(mocks.where.mock.calls[0][0]);
    expect(query.sql).toContain(' in (');
    expect(query.params).toEqual(expect.arrayContaining(['r1', 'r2']));
    expect(mocks.updateSet).toHaveBeenCalledWith({
      status: 'dismissed',
      resolvedAt,
      resolvedBy: ADMIN_ID,
    });
  });

  it('resolves the target’s notification in the same transaction, leaving the "nothing left open" check to it', async () => {
    const tx = makeTx();
    await closeOpenReports(tx as never, {
      reportIds: ['r1', 'r2'],
      targetType: 'chunk',
      targetId: TARGET_ID.toUpperCase(),
      status: 'actioned',
      resolvedBy: ADMIN_ID,
      resolvedAt: new Date(),
    });

    // The key is the one `submitContentReport` wrote the notification under.
    expect(mocks.resolveAdminNotification).toHaveBeenCalledTimes(1);
    expect(mocks.resolveAdminNotification).toHaveBeenCalledWith(
      tx,
      `report:chunk:${TARGET_ID}`,
      expect.any(Function)
    );
  });

  it('leaves the notification alone when it closed nothing', async () => {
    mocks.returning.mockResolvedValue([]);
    await closeOpenReports(makeTx() as never, {
      reportIds: ['r1'],
      targetType: 'chunk',
      targetId: TARGET_ID,
      status: 'actioned',
      resolvedBy: ADMIN_ID,
      resolvedAt: new Date(),
    });
    expect(mocks.resolveAdminNotification).not.toHaveBeenCalled();
  });
});

describe('recordReportResolution', () => {
  it('closes every open report on the target as actioned and logs one resolve_report row', async () => {
    const ids = await record('remove');

    expect(ids).toEqual(['r1', 'r2']);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'actioned' }));
    expect(mocks.logModerationAction).toHaveBeenCalledTimes(1);
    expect(mocks.logModerationAction).toHaveBeenCalledWith(expect.anything(), {
      actorId: ADMIN_ID,
      action: 'resolve_report',
      targetType: 'topic_post',
      targetId: TARGET_ID,
      reason: 'Spam',
      metadata: { reportIds: ['r1', 'r2'], reportCount: 2, resolution: 'remove' },
      ipAddress: '203.0.113.1',
    });
  });

  it('closes a dismissal as dismissed and logs dismiss_report', async () => {
    await record('dismiss');

    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'dismissed' }));
    expect(mocks.logModerationAction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'dismiss_report' })
    );
  });

  it('writes no audit row when nothing was open any more', async () => {
    mocks.returning.mockResolvedValue([]);

    expect(await record('handled')).toEqual([]);
    expect(mocks.logModerationAction).not.toHaveBeenCalled();
  });
});
