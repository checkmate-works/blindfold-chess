import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from './route';

const authorizeMobileRequest = vi.fn();
vi.mock('@/lib/mobile-api/auth', () => ({
  authorizeMobileRequest: (...args: unknown[]) => authorizeMobileRequest(...args),
}));
vi.mock('server-only', () => ({}));

const getExpHeatmapData = vi.fn();
vi.mock('@/app/[locale]/(protected)/mypage/(confirmed)/_lib/getExpHeatmapData', () => ({
  getExpHeatmapData: (...args: unknown[]) => getExpHeatmapData(...args),
}));

const get = () =>
  GET(
    new Request('http://localhost/api/mobile/v1/activity', {
      headers: { Authorization: 'Bearer t' },
    })
  );

describe('GET /api/mobile/v1/activity', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    getExpHeatmapData.mockReset().mockResolvedValue({
      daily: { '2026-11-28': 30 },
      dailyByModule: { '2026-11-28': { legal_moves: 30 } },
      asOf: '2026-11-29T03:00:00.000Z',
    });
  });

  it("answers the token user's activity", async () => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      daily: { '2026-11-28': 30 },
      dailyByModule: { '2026-11-28': { legal_moves: 30 } },
      asOf: '2026-11-29T03:00:00.000Z',
    });
    expect(getExpHeatmapData).toHaveBeenCalledWith('u1');
  });

  it('answers the auth failure without loading anything', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: new Response(null, { status: 401 }),
    });
    const response = await get();
    expect(response.status).toBe(401);
    expect(getExpHeatmapData).not.toHaveBeenCalled();
  });
});
