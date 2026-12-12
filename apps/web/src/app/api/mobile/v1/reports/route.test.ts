import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const submitContentReport = vi.fn();
vi.mock('@/lib/moderation/reports/submit', () => ({
  submitContentReport: (...args: unknown[]) => submitContentReport(...args),
}));

const TARGET_ID = '11111111-1111-4111-8111-111111111111';
const body = { targetType: 'topic_post', targetId: TARGET_ID, reason: 'spam', details: 'ads' };
const request = (payload: unknown) =>
  new Request('http://localhost/api/mobile/v1/reports', {
    method: 'POST',
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

describe('POST /api/mobile/v1/reports', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    submitContentReport.mockReset().mockResolvedValue({ success: true, alreadyReported: false });
  });

  it('files the report through the shared core as the signed-in member', async () => {
    const response = await POST(request(body));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, alreadyReported: false });
    expect(submitContentReport).toHaveBeenCalledWith({ reporterId: 'u1', ...body });
  });

  it('leaves the rate limit to the core, not the auth guard', async () => {
    await POST(request(body));
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request));
  });

  it('passes through the auth failure', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: new Response(null, { status: 401 }),
    });
    const response = await POST(request(body));

    expect(response.status).toBe(401);
    expect(submitContentReport).not.toHaveBeenCalled();
  });

  it('refuses an account without a profile', async () => {
    userHasProfile.mockResolvedValue(false);
    const response = await POST(request(body));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: 'profileRequired' });
    expect(submitContentReport).not.toHaveBeenCalled();
  });

  it.each([
    ['rateLimited', 429],
    ['targetNotFound', 404],
    ['invalidInput', 422],
    ['detailsRequired', 422],
    ['detailsTooLong', 422],
    ['cannotReportOwnContent', 422],
  ])('answers %s with %i', async (error, status) => {
    submitContentReport.mockResolvedValue({ error });
    const response = await POST(request(body));

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error });
  });

  it('reports a duplicate as success with alreadyReported', async () => {
    submitContentReport.mockResolvedValue({ success: true, alreadyReported: true });
    const response = await POST(request(body));

    expect(await response.json()).toEqual({ success: true, alreadyReported: true });
  });

  it('hands a non-JSON body to the core as missing fields', async () => {
    const response = await POST(
      new Request('http://localhost/api/mobile/v1/reports', {
        method: 'POST',
        headers: { Authorization: 'Bearer t' },
        body: 'not json',
      })
    );

    expect(response.status).toBe(200);
    expect(submitContentReport).toHaveBeenCalledWith({
      reporterId: 'u1',
      targetType: undefined,
      targetId: undefined,
      reason: undefined,
      details: undefined,
    });
  });
});
