import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { mobileError } from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { recordActivityEvent } from '@/lib/users/activity-log';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/users/activity-log', () => ({ recordActivityEvent: vi.fn() }));
vi.mock('@/lib/sentry/capture-error');

function post(body: unknown): Request {
  return new Request('https://example.test/api/mobile/v1/session-events', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/mobile/v1/session-events', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
  });

  it.each(['login', 'logout'])('records a %s for the caller, banned or not', async (event) => {
    const response = await POST(post({ event }));

    expect(response.status).toBe(200);
    expect(recordActivityEvent).toHaveBeenCalledWith({ userId: 'user-1', action: event });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.reportSessionEvent,
      allowBanned: true,
    });
  });

  it.each([{ event: 'delete_account' }, {}])('refuses %j', async (body) => {
    const response = await POST(post(body));

    expect(response.status).toBe(400);
    expect(recordActivityEvent).not.toHaveBeenCalled();
  });

  it('records nothing for a caller who is not authorized', async () => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: false,
      response: mobileError('unauthorized', 401),
    });
    const response = await POST(post({ event: 'login' }));

    expect(response.status).toBe(401);
    expect(recordActivityEvent).not.toHaveBeenCalled();
  });
});
