import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockChain } from '@/lib/db/__test-support__/query-chain';

import { countOpenReportedTargets, getReportedTargetDetail, listReportedTargets } from './queue';

const { mockSelect } = vi.hoisted(() => ({ mockSelect: vi.fn() }));

vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return { ...(await actualDbSchema()), db: { select: mockSelect } };
});

const TARGET_ID = '00000000-0000-4000-8000-0000000000c1';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000b1';
const REPORTER_A = '00000000-0000-4000-8000-0000000000e1';
const REPORTER_B = '00000000-0000-4000-8000-0000000000e2';

const snapshot = { title: null, body: 'reported text', context: {}, attachments: [] };

/** Queue the rows each `db.select()` call resolves to, in call order. */
function queueSelects(...results: unknown[][]) {
  for (const rows of results) mockSelect.mockReturnValueOnce(mockChain(rows));
}

beforeEach(() => {
  mockSelect.mockReset();
});

describe('listReportedTargets', () => {
  it('returns one row per target with its reasons tallied and the author named', async () => {
    const first = new Date('2026-12-05T00:00:00Z');
    queueSelects(
      [
        {
          targetType: 'topic_post',
          targetId: TARGET_ID,
          reportCount: 3,
          reasons: ['spam', 'harassment', 'spam'],
          firstReportedAt: first,
          lastReportedAt: first,
          lastResolvedAt: null,
          targetAuthorId: AUTHOR_ID,
          latestSnapshot: snapshot,
        },
      ],
      [{ count: 1 }],
      [{ id: AUTHOR_ID, username: 'author' }]
    );

    const { rows, totalCount } = await listReportedTargets({
      status: 'open',
      page: 1,
      pageSize: 20,
    });

    expect(totalCount).toBe(1);
    expect(rows).toEqual([
      expect.objectContaining({
        targetType: 'topic_post',
        targetId: TARGET_ID,
        reportCount: 3,
        reasonCounts: { spam: 2, harassment: 1 },
        targetAuthorUsername: 'author',
        latestSnapshot: snapshot,
      }),
    ]);
  });
});

describe('countOpenReportedTargets', () => {
  it('counts targets, not reports', async () => {
    queueSelects([{ count: 4 }]);

    expect(await countOpenReportedTargets()).toBe(4);
  });
});

describe('getReportedTargetDetail', () => {
  it('is null for a target nobody reported', async () => {
    queueSelects([]);

    expect(await getReportedTargetDetail('topic_post', TARGET_ID)).toBeNull();
  });

  it("returns every report with each reporter's track record and the author's history", async () => {
    const at = new Date('2026-12-05T00:00:00Z');
    const report = (id: string, reporterId: string, status: string) => ({
      id,
      reporterId,
      targetAuthorId: AUTHOR_ID,
      reason: 'spam',
      details: null,
      snapshot,
      contentHash: 'hash',
      status,
      createdAt: at,
      resolvedAt: null,
    });
    queueSelects(
      [report('r1', REPORTER_A, 'dismissed'), report('r2', REPORTER_B, 'open')],
      // reporter history, author profile, author's actioned targets, reporter names
      [
        { reporterId: REPORTER_A, total: 5, actioned: 1, dismissed: 4 },
        { reporterId: REPORTER_B, total: 1, actioned: 0, dismissed: 0 },
      ],
      [{ username: 'author', bannedAt: new Date() }],
      [{ count: 2 }],
      [
        { id: REPORTER_A, username: 'alice' },
        { id: REPORTER_B, username: 'bob' },
      ]
    );

    const detail = await getReportedTargetDetail('topic_post', TARGET_ID);

    expect(detail?.reports.map((r) => [r.id, r.reporterUsername])).toEqual([
      ['r1', 'alice'],
      ['r2', 'bob'],
    ]);
    expect(detail?.reporterHistory.get(REPORTER_A)).toEqual({
      total: 5,
      actioned: 1,
      dismissed: 4,
    });
    expect(detail?.author).toEqual({
      id: AUTHOR_ID,
      username: 'author',
      banned: true,
      actionedTargetCount: 2,
    });
  });
});
