import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { findMobileMemberId } from '@/lib/mobile-api/member-profile';
import { mobileError } from '@/lib/mobile-api/response';
import { followUser, unfollowByUsername } from '@/lib/social/follow-write';

import { DELETE, POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/member-profile', () => ({ findMobileMemberId: vi.fn() }));
vi.mock('@/lib/social/follow-write', () => ({ followUser: vi.fn(), unfollowByUsername: vi.fn() }));
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { toggleFollow: { action: 'follow' } },
}));

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const send = (handler: typeof POST, method: string, username = 'alice') =>
  handler(
    new Request(`https://example.test/api/mobile/v1/members/${username}/follow`, {
      method,
      headers: { Authorization: 'Bearer t' },
    }),
    { params: Promise.resolve({ username }) }
  );

beforeEach(() => {
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: ME } });
  userHasProfile.mockReset().mockResolvedValue(true);
  vi.mocked(findMobileMemberId).mockReset().mockResolvedValue(OTHER);
  vi.mocked(followUser).mockReset().mockResolvedValue({ changed: true });
  vi.mocked(unfollowByUsername).mockReset().mockResolvedValue({ changed: true });
});

describe.each([
  ['POST', POST],
  ['DELETE', DELETE],
])('%s /api/mobile/v1/members/[username]/follow, for a caller who may not write', (method, run) => {
  it.each([
    ['unauthorized', 401],
    ['banned', 403],
    ['rateLimited', 429],
  ] as const)('passes the %s refusal through and writes nothing', async (error, status) => {
    authorizeMobileRequest.mockResolvedValue({ ok: false, response: mobileError(error, status) });

    const response = await send(run, method);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(followUser).not.toHaveBeenCalled();
    expect(unfollowByUsername).not.toHaveBeenCalled();
  });

  it('answers 403 profileRequired to a member with no username, and writes nothing', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await send(run, method);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(followUser).not.toHaveBeenCalled();
    expect(unfollowByUsername).not.toHaveBeenCalled();
  });

  it('counts against the web follow rate limit', async () => {
    await send(run, method);

    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'follow' },
    });
  });
});

describe('POST /api/mobile/v1/members/[username]/follow', () => {
  it('follows the member the username names to the viewer', async () => {
    const response = await send(POST, 'POST');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ following: true });
    expect(findMobileMemberId).toHaveBeenCalledWith(ME, 'alice');
    expect(followUser).toHaveBeenCalledWith(ME, OTHER);
  });

  it('answers the same when the member is already followed', async () => {
    vi.mocked(followUser).mockResolvedValue({ changed: false });

    const response = await send(POST, 'POST');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ following: true });
  });

  it('answers 404 notFound for a member the viewer may not be shown, and writes nothing', async () => {
    vi.mocked(findMobileMemberId).mockResolvedValue(null);

    const response = await send(POST, 'POST');

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
    expect(followUser).not.toHaveBeenCalled();
  });

  it('answers 422 cannotFollowSelf when the member names themselves, and writes nothing', async () => {
    vi.mocked(findMobileMemberId).mockResolvedValue(ME);

    const response = await send(POST, 'POST');

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'cannotFollowSelf' });
    expect(followUser).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/mobile/v1/members/[username]/follow', () => {
  it('unfollows the member', async () => {
    const response = await send(DELETE, 'DELETE');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ following: false });
    expect(unfollowByUsername).toHaveBeenCalledWith(ME, 'alice');
  });

  it('answers the same for a username nobody has or a member not followed, without asking who may be shown', async () => {
    vi.mocked(unfollowByUsername).mockResolvedValue({ changed: false });
    vi.mocked(findMobileMemberId).mockResolvedValue(null);

    const response = await send(DELETE, 'DELETE', 'nobody');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ following: false });
    expect(findMobileMemberId).not.toHaveBeenCalled();
  });
});
