import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { writeProfileVisibility } from '@/lib/users/profile-visibility-store';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/users/profile-visibility-store', () => ({ writeProfileVisibility: vi.fn() }));

function request(body: unknown): Request {
  return new Request('https://example.test/api/mobile/v1/profile-visibility', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/mobile/v1/profile-visibility', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
    vi.mocked(writeProfileVisibility).mockResolvedValue(true);
  });

  it.each(['public', 'private'])('stores %s and echoes it', async (visibility) => {
    const response = await POST(request({ visibility }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ profileVisibility: visibility });
    expect(writeProfileVisibility).toHaveBeenCalledWith('user-1', visibility);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it.each([{}, { visibility: 'followers' }, { visibility: true }, 'not json'])(
    'refuses %j as invalid_input',
    async (body) => {
      const response = await POST(request(body));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_input' });
      expect(writeProfileVisibility).not.toHaveBeenCalled();
    }
  );

  it('answers 409 when the user has no profile yet', async () => {
    vi.mocked(writeProfileVisibility).mockResolvedValue(false);
    const response = await POST(request({ visibility: 'private' }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'username_required' });
  });

  it('returns the auth failure untouched', async () => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'banned' }, { status: 403 }),
    });
    const response = await POST(request({ visibility: 'private' }));
    expect(response.status).toBe(403);
    expect(writeProfileVisibility).not.toHaveBeenCalled();
  });
});
