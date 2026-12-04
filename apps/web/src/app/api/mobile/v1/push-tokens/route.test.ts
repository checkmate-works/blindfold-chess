import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { registerPushToken, unregisterPushToken } from '@/lib/push/tokens';

import { DELETE, POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/push/tokens', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/push/tokens')>()),
  registerPushToken: vi.fn(),
  unregisterPushToken: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db: {}, pushTokens: {} }));

const TOKEN = 'ExponentPushToken[abcdefghijklmnopqrstuv]';

function request(method: 'POST' | 'DELETE', body: unknown): Request {
  return new Request('https://example.test/api/mobile/v1/push-tokens', {
    method,
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('/api/mobile/v1/push-tokens', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
  });

  it('POST registers the token for the signed-in member', async () => {
    const response = await POST(request('POST', { token: TOKEN, platform: 'ios', locale: 'ja' }));

    expect(response.status).toBe(200);
    expect(registerPushToken).toHaveBeenCalledWith('user-1', TOKEN, 'ios', 'ja');
  });

  it.each([
    { token: 'not-a-token', platform: 'ios', locale: 'ja' },
    { token: TOKEN, platform: 'web', locale: 'ja' },
    { token: TOKEN, platform: 'ios', locale: 'fr' },
    { token: TOKEN, platform: 'ios' },
    { token: TOKEN },
  ])('POST refuses %j', async (body) => {
    const response = await POST(request('POST', body));

    expect(response.status).toBe(400);
    expect(registerPushToken).not.toHaveBeenCalled();
  });

  it('DELETE forgets the token for the signed-in member only', async () => {
    const req = request('DELETE', { token: TOKEN });
    const response = await DELETE(req);
    expect(authorizeMobileRequest).toHaveBeenCalledWith(req, { allowBanned: true });

    expect(response.status).toBe(200);
    expect(unregisterPushToken).toHaveBeenCalledWith('user-1', TOKEN);
  });
});
