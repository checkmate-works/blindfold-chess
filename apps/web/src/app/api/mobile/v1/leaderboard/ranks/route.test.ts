import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { getUserRanks } from '@/app/[locale]/(public)/leaderboard/_actions/getUserRanks';
import { ALL_LEADERBOARD_ENTRIES } from '@/app/[locale]/(public)/leaderboard/_lib/types';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/app/[locale]/(public)/leaderboard/_actions/getUserRanks', () => ({
  getUserRanks: vi.fn(),
}));

const request = (query = '') =>
  new Request(`https://example.test/api/mobile/v1/leaderboard/ranks${query}`, {
    headers: { Authorization: 'Bearer token' },
  });

const RANKS = [{ module: 'square_colors', key: 'default', rank: 4 }];

describe('GET /api/mobile/v1/leaderboard/ranks', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    vi.mocked(getUserRanks)
      .mockReset()
      .mockResolvedValue(RANKS as never);
  });

  it("answers the member's own ranks for the period, with every board in display order", async () => {
    const response = await GET(request('?period=monthly'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      period: 'monthly',
      ranks: RANKS,
      boards: ALL_LEADERBOARD_ENTRIES,
    });
    expect(getUserRanks).toHaveBeenCalledWith('u1', 'monthly');
  });

  it('lists each board as just its module and key', async () => {
    const { boards } = await (await GET(request())).json();

    expect(boards.length).toBeGreaterThan(0);
    for (const board of boards) expect(Object.keys(board).sort()).toEqual(['key', 'module']);
  });

  it('falls back to all-time for a missing or unknown period', async () => {
    await GET(request('?period=daily'));
    expect(getUserRanks).toHaveBeenCalledWith('u1', 'all-time');
  });
});
