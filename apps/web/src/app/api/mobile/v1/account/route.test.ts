import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { captureError } from '@/lib/sentry/capture-error';
import { deleteAccount } from '@/lib/users/delete-account';

import { DELETE } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/users/delete-account', () => ({ deleteAccount: vi.fn() }));
vi.mock('@/lib/sentry/capture-error');

const USER = { id: 'user-1' };

function deleteRequest(): Request {
  return new Request('https://example.test/api/mobile/v1/account', {
    method: 'DELETE',
    headers: { Authorization: 'Bearer token' },
  });
}

describe('DELETE /api/mobile/v1/account', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({ ok: true, user: USER as never });
    vi.mocked(deleteAccount).mockResolvedValue({ ok: true });
  });

  it('deletes the caller under the web deletion budget, refusing a banned account', async () => {
    const response = await DELETE(deleteRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(deleteAccount).toHaveBeenCalledWith('user-1');
    // No `allowBanned`: the web's action refuses a banned account too.
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.deleteAccount,
    });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('returns the auth failure untouched and deletes nothing', async () => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });
    const response = await DELETE(deleteRequest());
    expect(response.status).toBe(401);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('answers 500 with the deletion error code when the deletion fails', async () => {
    vi.mocked(deleteAccount).mockResolvedValue({
      ok: false,
      error: 'failed_to_cancel_subscription',
    });
    const response = await DELETE(deleteRequest());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'failed_to_cancel_subscription' });
  });

  it('answers 503 temporarilyUnavailable when the deletion throws', async () => {
    const error = new Error('fetch failed');
    vi.mocked(deleteAccount).mockRejectedValue(error);
    const response = await DELETE(deleteRequest());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'temporarilyUnavailable' });
    expect(captureError).toHaveBeenCalledWith(error, '[mobile-api] account', expect.anything());
  });
});
