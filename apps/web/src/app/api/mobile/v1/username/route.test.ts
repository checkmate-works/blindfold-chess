import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { createProfileForUser } from '@/lib/users/create-profile';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/users/create-profile', () => ({ createProfileForUser: vi.fn() }));

function request(body: unknown, platform?: string): Request {
  return new Request('https://example.test/api/mobile/v1/username', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer token',
      'Content-Type': 'application/json',
      ...(platform ? { 'X-App-Platform': platform } : {}),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/mobile/v1/username', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
    vi.mocked(createProfileForUser).mockResolvedValue({ success: true });
  });

  it('creates the profile with the username and the display name', async () => {
    const response = await POST(request({ username: 'chess_player1', displayName: 'チェス太郎' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(createProfileForUser).toHaveBeenCalledWith(
      'user-1',
      {
        username: 'chess_player1',
        displayName: 'チェス太郎',
      },
      null,
      { requireTermsAcceptance: false }
    );
  });

  it('passes the optional country on with the names', async () => {
    await POST(request({ username: 'chess_player1', country: 'JP' }));
    expect(createProfileForUser).toHaveBeenCalledWith(
      'user-1',
      { username: 'chess_player1', displayName: undefined, country: 'JP' },
      null,
      { requireTermsAcceptance: false }
    );
  });

  it('passes the chosen profile visibility on with the names', async () => {
    await POST(request({ username: 'chess_player1', profileVisibility: 'private' }));
    expect(createProfileForUser).toHaveBeenCalledWith(
      'user-1',
      { username: 'chess_player1', displayName: undefined, profileVisibility: 'private' },
      null,
      { requireTermsAcceptance: false }
    );
  });

  it('leaves the display name to the core when the app sends only a username', async () => {
    await POST(request({ username: 'chess_player1' }));
    expect(createProfileForUser).toHaveBeenCalledWith(
      'user-1',
      {
        username: 'chess_player1',
        displayName: undefined,
      },
      null,
      { requireTermsAcceptance: false }
    );
  });

  it.each([{ username: 1, displayName: ['a'] }, 'not json'])(
    'passes no name on from %j',
    async (body) => {
      await POST(request(body));
      expect(createProfileForUser).toHaveBeenCalledWith(
        'user-1',
        {
          username: undefined,
          displayName: undefined,
        },
        null,
        { requireTermsAcceptance: false }
      );
    }
  );

  it('passes the terms version the app showed on, without requiring it', async () => {
    await POST(request({ username: 'chess_player1', acceptedTermsVersion: '2026-12-06' }));
    expect(createProfileForUser).toHaveBeenCalledWith(
      'user-1',
      { username: 'chess_player1', displayName: undefined, acceptedTermsVersion: '2026-12-06' },
      null,
      { requireTermsAcceptance: false }
    );
  });

  it('passes no terms version on when the app sends something other than a string', async () => {
    await POST(request({ username: 'chess_player1', acceptedTermsVersion: 20261206 }));
    const [, input] = vi.mocked(createProfileForUser).mock.calls[0]!;
    expect(input.acceptedTermsVersion).toBeUndefined();
  });

  it.each(['ios', 'android'])('records %s as where the member registered', async (platform) => {
    await POST(request({ username: 'chess_player1' }, platform));
    expect(createProfileForUser).toHaveBeenCalledWith(
      'user-1',
      { username: 'chess_player1', displayName: undefined },
      platform,
      { requireTermsAcceptance: false }
    );
  });

  it('records no platform for the react-native-web preview', async () => {
    await POST(request({ username: 'chess_player1' }, 'web'));
    expect(createProfileForUser).toHaveBeenCalledWith(
      'user-1',
      { username: 'chess_player1', displayName: undefined },
      null,
      { requireTermsAcceptance: false }
    );
  });

  it("answers 422 with the core's error code", async () => {
    vi.mocked(createProfileForUser).mockResolvedValue({ error: 'display_name_inappropriate' });
    const response = await POST(request({ username: 'chess_player1', displayName: 'x' }));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'display_name_inappropriate' });
  });

  it('returns the auth failure untouched', async () => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'banned' }, { status: 403 }),
    });
    const response = await POST(request({ username: 'chess_player1' }));
    expect(response.status).toBe(403);
    expect(createProfileForUser).not.toHaveBeenCalled();
  });
});
