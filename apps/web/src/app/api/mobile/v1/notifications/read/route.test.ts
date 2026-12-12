import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  getMobileUnreadNotificationCount,
  markMobileNotificationsRead,
} from '@/lib/mobile-api/notifications';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/mobile-api/notifications', () => ({
  getMobileUnreadNotificationCount: vi.fn(),
  markMobileNotificationsRead: vi.fn(),
}));

function request(body: unknown): Request {
  return new Request('https://example.test/api/mobile/v1/notifications/read', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/mobile/v1/notifications/read', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
    vi.mocked(getMobileUnreadNotificationCount).mockResolvedValue(2);
  });

  it("marks one announcement's notifications read and answers the count left", async () => {
    const response = await POST(request({ slug: 'notice' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ unreadCount: 2 });
    expect(markMobileNotificationsRead).toHaveBeenCalledWith('user-1', { slug: 'notice' });
  });

  it('marks every notification the app lists with all: true', async () => {
    await POST(request({ all: true }));
    expect(markMobileNotificationsRead).toHaveBeenCalledWith('user-1', 'all');
  });

  it.each([{}, { slug: '' }, { slug: 3 }, { all: 'yes' }, 'not json'])(
    'refuses %j as invalid_input',
    async (body) => {
      const response = await POST(request(body));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_input' });
      expect(markMobileNotificationsRead).not.toHaveBeenCalled();
    }
  );

  it('returns the auth failure untouched', async () => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'signedOut' }, { status: 401 }),
    });
    const response = await POST(request({ all: true }));
    expect(response.status).toBe(401);
    expect(markMobileNotificationsRead).not.toHaveBeenCalled();
  });
});
