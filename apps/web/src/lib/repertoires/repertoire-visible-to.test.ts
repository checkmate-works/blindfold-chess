import { beforeEach, describe, expect, it, vi } from 'vitest';

import { whereThenLimit } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

const selectRows = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({ from: () => ({ where: whereThenLimit(selectRows) }) }),
  },
}));
vi.mock('@/lib/moderation/block');
vi.mock('@/lib/social/follows', () => ({ isFollowing: vi.fn() }));

const { isFollowing } = await import('@/lib/social/follows');
const { getRepertoireVisibleTo } = await import('./queries');

const REPERTOIRE = '22222222-2222-2222-2222-222222222222';
const OWNER = '11111111-1111-1111-1111-111111111111';
const STRANGER = '33333333-3333-3333-3333-333333333333';

function storedRepertoire(status: string, userId: string | null = OWNER) {
  selectRows.mockReturnValue([{ id: REPERTOIRE, userId, status, deletedAt: null }]);
}

beforeEach(() => {
  selectRows.mockReset();
  vi.mocked(isFollowing).mockReset().mockResolvedValue(false);
});

describe('getRepertoireVisibleTo', () => {
  it('admits anyone, signed in or not, to a public repertoire', async () => {
    storedRepertoire('public');

    expect(await getRepertoireVisibleTo(REPERTOIRE, null)).toEqual({ userId: OWNER });
    expect(await getRepertoireVisibleTo(REPERTOIRE, STRANGER)).toEqual({ userId: OWNER });
  });

  it.each(['private', 'building'])(
    'hides a %s repertoire from everyone but its owner',
    async (status) => {
      storedRepertoire(status);

      expect(await getRepertoireVisibleTo(REPERTOIRE, STRANGER)).toBeNull();
      expect(await getRepertoireVisibleTo(REPERTOIRE, null)).toBeNull();
      expect(await getRepertoireVisibleTo(REPERTOIRE, OWNER)).toEqual({ userId: OWNER });
    }
  );

  it('admits a follower, and nobody else, to a followers-only repertoire', async () => {
    storedRepertoire('followers_only');

    expect(await getRepertoireVisibleTo(REPERTOIRE, STRANGER)).toBeNull();
    expect(await getRepertoireVisibleTo(REPERTOIRE, null)).toBeNull();

    vi.mocked(isFollowing).mockResolvedValue(true);
    expect(await getRepertoireVisibleTo(REPERTOIRE, STRANGER)).toEqual({ userId: OWNER });
    expect(isFollowing).toHaveBeenLastCalledWith(STRANGER, OWNER);
  });

  it('keeps a public repertoire whose author was deleted, with nobody to notify', async () => {
    storedRepertoire('public', null);

    expect(await getRepertoireVisibleTo(REPERTOIRE, STRANGER)).toEqual({ userId: null });
  });

  it('reads a missing or deleted repertoire as null', async () => {
    selectRows.mockReturnValue([]);

    expect(await getRepertoireVisibleTo(REPERTOIRE, OWNER)).toBeNull();
  });

  it('reads a malformed id as null without querying', async () => {
    expect(await getRepertoireVisibleTo('not-a-uuid', OWNER)).toBeNull();
    expect(selectRows).not.toHaveBeenCalled();
  });
});
