import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { unblockUser } from '@/lib/moderation/block-write';

import { DELETE } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/moderation/block-write', () => ({ unblockUser: vi.fn() }));
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { toggleBlock: { action: 'block' } } }));

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const del = (userId: string) =>
  DELETE(
    new Request(`https://example.test/api/mobile/v1/blocks/${userId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer t' },
    }),
    { params: Promise.resolve({ userId }) }
  );

describe('DELETE /api/mobile/v1/blocks/[userId]', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: ME } });
    vi.mocked(unblockUser).mockReset().mockResolvedValue({ changed: true });
  });

  it('lifts the block with the block rate limit', async () => {
    const response = await del(OTHER);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ blocked: false });
    expect(unblockUser).toHaveBeenCalledWith(ME, OTHER);
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'block' },
    });
  });

  it('answers 200 when there is no block to lift', async () => {
    vi.mocked(unblockUser).mockResolvedValue({ changed: false });

    const response = await del(OTHER);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ blocked: false });
  });

  it('matches the id in any case', async () => {
    await del(OTHER.toUpperCase());
    expect(unblockUser).toHaveBeenCalledWith(ME, OTHER);
  });

  it('answers 400 invalidInput to an id that is not a UUID', async () => {
    const response = await del('not-a-uuid');

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalidInput' });
    expect(unblockUser).not.toHaveBeenCalled();
  });

  it('passes the auth failure through untouched', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'rateLimited' }, { status: 429 }),
    });

    const response = await del(OTHER);

    expect(response.status).toBe(429);
    expect(unblockUser).not.toHaveBeenCalled();
  });
});
