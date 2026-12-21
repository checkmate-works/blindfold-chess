import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getExpRanking } from './exp-ranking';
import { getExpViewerRank } from './exp-viewer-rank';
import { getOwnExpRank } from './own-exp-rank';

vi.mock('./exp-ranking', () => ({ getExpRanking: vi.fn() }));
vi.mock('./exp-viewer-rank', () => ({ getExpViewerRank: vi.fn() }));

const row = (userId: string, rank: number) => ({
  userId,
  rank,
  username: userId,
  displayName: null,
  avatarUrl: null,
  totalExp: 100 - rank,
  level: 3,
});

describe('getOwnExpRank', () => {
  beforeEach(() => {
    vi.mocked(getExpRanking)
      .mockReset()
      .mockResolvedValue([row('a', 1), row('me', 2)]);
    vi.mocked(getExpViewerRank).mockReset().mockResolvedValue(null);
  });

  it('reads the rank from the listed 50 when the member is among them', async () => {
    expect(await getOwnExpRank('me', 'weekly')).toBe(2);
    expect(getExpRanking).toHaveBeenCalledWith('weekly');
    expect(getExpViewerRank).not.toHaveBeenCalled();
  });

  it('counts it over every member otherwise', async () => {
    vi.mocked(getExpViewerRank).mockResolvedValue({ rank: 77, totalExp: 3, level: 1 });
    expect(await getOwnExpRank('someone-else', 'all-time')).toBe(77);
    expect(getExpViewerRank).toHaveBeenCalledWith('someone-else', 'all-time');
  });

  it('is null for a member with no place', async () => {
    expect(await getOwnExpRank('someone-else', 'monthly')).toBeNull();
  });
});
