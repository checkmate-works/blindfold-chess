import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockChain } from '@/lib/db/__test-support__/query-chain';
import type { UserActivityLog } from '@/lib/db/schema';

import { activityTargetKey, resolveActivityTargetLinks, resolveTargetLinks } from './target-links';

const { mockSelect } = vi.hoisted(() => ({ mockSelect: vi.fn() }));

vi.mock('@/lib/db', async () => {
  const actual = await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema');
  return { ...actual, db: { select: mockSelect } };
});

const USER_ID = '00000000-0000-4000-8000-000000000001';
const CHUNK_ID = '00000000-0000-4000-8000-000000000002';
const REVISION_ID = '00000000-0000-4000-8000-000000000003';
const POSITION_ID = '00000000-0000-4000-8000-000000000004';

function log(targetType: string, targetId: string): UserActivityLog {
  return { targetType, targetId } as UserActivityLog;
}

beforeEach(() => {
  mockSelect.mockReset();
});

describe('resolveTargetLinks', () => {
  it('links a user target to their public profile', async () => {
    mockSelect.mockReturnValueOnce(mockChain([{ id: USER_ID, username: 'alice' }]));

    const links = await resolveTargetLinks([{ targetType: 'user', targetId: USER_ID }]);

    expect(links.get(activityTargetKey('user', USER_ID))).toEqual({
      path: '/u/alice',
      label: 'alice',
    });
  });

  it('leaves out a target whose row the lookup did not return', async () => {
    mockSelect.mockReturnValueOnce(mockChain([]));

    const links = await resolveTargetLinks([{ targetType: 'user', targetId: USER_ID }]);

    expect(links.size).toBe(0);
  });

  it('resolves content targets the same way the activity log does', async () => {
    mockSelect.mockReturnValueOnce(
      mockChain([{ id: CHUNK_ID, slug: 'italian', title: 'Italian' }])
    );

    const links = await resolveTargetLinks([{ targetType: 'chunk', targetId: CHUNK_ID }]);

    expect(links.get(activityTargetKey('chunk', CHUNK_ID))).toEqual({
      path: '/chunks/italian',
      label: 'Italian',
    });
  });

  it.each([
    ['puzzle', `/practice/puzzle/${POSITION_ID}/history`],
    ['memory', `/practice/position-memory/${POSITION_ID}/history`],
  ])("links an edit of a %s problem to the problem's edit history", async (type, path) => {
    mockSelect.mockReturnValueOnce(
      mockChain([{ id: REVISION_ID, positionId: POSITION_ID, type, title: 'Mate in two' }])
    );

    const links = await resolveTargetLinks([
      { targetType: 'problem_revision', targetId: REVISION_ID },
    ]);

    expect(links.get(activityTargetKey('problem_revision', REVISION_ID))).toEqual({
      path,
      label: 'Mate in two',
    });
  });

  it('skips unknown target types and missing ids without querying', async () => {
    const links = await resolveTargetLinks([
      { targetType: 'repertoire_line', targetId: CHUNK_ID },
      { targetType: 'chunk', targetId: null },
    ]);

    expect(links.size).toBe(0);
    expect(mockSelect).not.toHaveBeenCalled();
  });
});

describe('resolveActivityTargetLinks', () => {
  it('does not look up user targets, which the activity log links to the admin page', async () => {
    const links = await resolveActivityTargetLinks([log('user', USER_ID)]);

    expect(links.size).toBe(0);
    expect(mockSelect).not.toHaveBeenCalled();
  });
});
