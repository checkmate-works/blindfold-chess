import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { writeLeaderboardHidden } from '@/lib/users/leaderboard-visibility';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth', () => ({ authorizeMobileRequest: vi.fn() }));
vi.mock('@/lib/users/leaderboard-visibility', () => ({ writeLeaderboardHidden: vi.fn() }));

function request(body: unknown): Request {
  return new Request('https://example.test/api/mobile/v1/leaderboard-visibility', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/mobile/v1/leaderboard-visibility', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({ ok: true, user: { id: 'user-1' } as never });
    vi.mocked(writeLeaderboardHidden).mockResolvedValue(true);
  });

  it.each([true, false])('stores hidden=%s and echoes it', async (hidden) => {
    const response = await POST(request({ hidden }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ hiddenFromLeaderboard: hidden });
    expect(writeLeaderboardHidden).toHaveBeenCalledWith('user-1', hidden);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it.each([{}, { hidden: 'true' }, 'not json'])('refuses %j as invalid_input', async (body) => {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_input' });
    expect(writeLeaderboardHidden).not.toHaveBeenCalled();
  });

  it('answers 409 when the user has no profile yet', async () => {
    vi.mocked(writeLeaderboardHidden).mockResolvedValue(false);
    const response = await POST(request({ hidden: true }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'username_required' });
  });

  it('returns the auth failure untouched', async () => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'banned' }, { status: 403 }),
    });
    const response = await POST(request({ hidden: true }));
    expect(response.status).toBe(403);
    expect(writeLeaderboardHidden).not.toHaveBeenCalled();
  });
});
