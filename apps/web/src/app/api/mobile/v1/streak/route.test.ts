import { TIME_ZONE_HEADER } from '@blindfold-chess/features/streak';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { getStreakDisplay } from '@/lib/streak/streak-display';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/streak/streak-display', () => ({ getStreakDisplay: vi.fn() }));
vi.mock('@/lib/streak/time-zone', () => ({
  timeZoneFromRequest: (request: Request) => request.headers.get('X-Time-Zone'),
}));

describe('GET /api/mobile/v1/streak', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
  });

  it('counts in the zone the device reports', async () => {
    vi.mocked(getStreakDisplay).mockResolvedValue({ current: 4, longest: 9 });

    const response = await GET(
      new Request('https://example.test/api/mobile/v1/streak', {
        headers: { Authorization: 'Bearer token', [TIME_ZONE_HEADER]: 'Asia/Tokyo' },
      })
    );

    expect(await response.json()).toEqual({ streak: { current: 4, longest: 9 } });
    expect(getStreakDisplay).toHaveBeenCalledWith('user-1', 'Asia/Tokyo');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('answers null when the member turned the streak off', async () => {
    vi.mocked(getStreakDisplay).mockResolvedValue(null);

    const response = await GET(new Request('https://example.test/api/mobile/v1/streak'));

    expect(await response.json()).toEqual({ streak: null });
  });
});
