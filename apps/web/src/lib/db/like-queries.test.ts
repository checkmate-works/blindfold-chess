import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAnonymousViewerHash as mockGetAnonymousViewerHash } from '@/lib/likes/__mocks__/visitor';

const mockCountRows = vi.fn();
const mockViewerLikeRows = vi.fn();
const mockCountGroups = vi.fn();
const mockWhere = vi.fn();

vi.mock('@/lib/likes/visitor');

vi.mock('@/lib/db/list-query', () => ({
  countRows: (...args: unknown[]) => mockCountRows(...args),
}));

// `eq` / `and` / `inArray` record their operands so a test can see which
// column "liked by me" was matched on.
vi.mock('drizzle-orm', () => ({
  eq: (column: unknown, value: unknown) => ({ eq: [column, value] }),
  and: (...conditions: unknown[]) => ({ and: conditions }),
  inArray: (column: unknown, values: unknown) => ({ inArray: [column, values] }),
  count: () => 'count(*)',
}));

vi.mock('./index', () => ({
  db: {
    select: (fields: Record<string, unknown>) => ({
      from: () => ({
        where: (condition: unknown) => {
          mockWhere(condition);
          if ('likeCount' in fields) return { groupBy: () => mockCountGroups() };
          const rows = mockViewerLikeRows();
          // getLikeMeta chains `.limit(1)`; getLikeMetaMap awaits directly.
          return Object.assign(Promise.resolve(rows), { limit: () => Promise.resolve(rows) });
        },
      }),
    }),
  },
  likes: {
    id: 'id',
    userId: 'user_id',
    visitorHash: 'visitor_hash',
    targetType: 'target_type',
    targetId: 'target_id',
  },
}));

const { getLikeMeta, getLikeMetaMap, resolveLikedByViewerCondition } =
  await import('./like-queries');

const MEMBER_ID = 'member-1';
const VISITOR_HASH = 'b'.repeat(64);
const TARGET_A = '11111111-1111-1111-1111-111111111111';
const TARGET_B = '22222222-2222-2222-2222-222222222222';

beforeEach(() => {
  mockCountRows.mockResolvedValue(3);
  mockCountGroups.mockResolvedValue([
    { targetId: TARGET_A, likeCount: 3 },
    { targetId: TARGET_B, likeCount: 1 },
  ]);
  mockViewerLikeRows.mockReturnValue([{ id: 'like-1', targetId: TARGET_A }]);
});

describe('resolveLikedByViewerCondition', () => {
  it('matches a member on user_id without reading the visitor cookie', async () => {
    expect(await resolveLikedByViewerCondition(MEMBER_ID)).toEqual({
      eq: ['user_id', MEMBER_ID],
    });
    expect(mockGetAnonymousViewerHash).not.toHaveBeenCalled();
  });

  it('matches a signed-out visitor on visitor_hash', async () => {
    mockGetAnonymousViewerHash.mockResolvedValueOnce(VISITOR_HASH);
    expect(await resolveLikedByViewerCondition()).toEqual({
      eq: ['visitor_hash', VISITOR_HASH],
    });
  });

  it('answers null when the viewer is neither a member nor a known visitor', async () => {
    expect(await resolveLikedByViewerCondition()).toBeNull();
  });
});

describe('getLikeMeta', () => {
  it("reads a signed-out visitor's likedByMe by visitor_hash", async () => {
    mockGetAnonymousViewerHash.mockResolvedValueOnce(VISITOR_HASH);

    expect(await getLikeMeta('chunk', TARGET_A)).toEqual({ likeCount: 3, likedByMe: true });
    expect(mockWhere).toHaveBeenCalledWith({
      and: [
        { eq: ['visitor_hash', VISITOR_HASH] },
        { eq: ['target_type', 'chunk'] },
        { eq: ['target_id', TARGET_A] },
      ],
    });
  });

  it("reads a member's likedByMe by user_id", async () => {
    expect(await getLikeMeta('chunk', TARGET_A, MEMBER_ID)).toEqual({
      likeCount: 3,
      likedByMe: true,
    });
    expect(mockWhere).toHaveBeenCalledWith(
      expect.objectContaining({ and: expect.arrayContaining([{ eq: ['user_id', MEMBER_ID] }]) })
    );
  });

  it('issues no "did I like this" query when the viewer has no identity', async () => {
    expect(await getLikeMeta('chunk', TARGET_A)).toEqual({ likeCount: 3, likedByMe: false });
    expect(mockWhere).not.toHaveBeenCalled();
    expect(mockCountRows).toHaveBeenCalledTimes(1);
  });
});

describe('getLikeMetaMap', () => {
  it("reads a signed-out visitor's likedByMe by visitor_hash", async () => {
    mockGetAnonymousViewerHash.mockResolvedValueOnce(VISITOR_HASH);

    const map = await getLikeMetaMap('chunk', [TARGET_A, TARGET_B]);

    expect(map.get(TARGET_A)).toEqual({ likeCount: 3, likedByMe: true });
    expect(map.get(TARGET_B)).toEqual({ likeCount: 1, likedByMe: false });
    expect(mockWhere).toHaveBeenCalledWith({
      and: [
        { eq: ['visitor_hash', VISITOR_HASH] },
        { eq: ['target_type', 'chunk'] },
        { inArray: ['target_id', [TARGET_A, TARGET_B]] },
      ],
    });
  });

  it('issues only the count query when the viewer has no identity', async () => {
    const map = await getLikeMetaMap('chunk', [TARGET_A, TARGET_B]);

    expect(map.get(TARGET_A)).toEqual({ likeCount: 3, likedByMe: false });
    expect(mockWhere).toHaveBeenCalledTimes(1);
    expect(mockViewerLikeRows).not.toHaveBeenCalled();
  });

  it('reads nothing for an empty id list', async () => {
    expect((await getLikeMetaMap('chunk', [])).size).toBe(0);
    expect(mockGetAnonymousViewerHash).not.toHaveBeenCalled();
    expect(mockWhere).not.toHaveBeenCalled();
  });
});
