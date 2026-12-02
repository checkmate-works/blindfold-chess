import { generateKeyPairSync, verify } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AppleSignInConfig } from './config';
import {
  AppleGrantRejectedError,
  createAppleClientSecret,
  exchangeAppleAuthorizationCode,
  revokeAppleRefreshToken,
  validateAppleRefreshToken,
} from './token-api';

vi.mock('server-only', () => ({}));

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });

const config: AppleSignInConfig = {
  teamId: 'TEAM123456',
  keyId: 'KEY1234567',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  servicesId: 'online.blindfoldchess.web',
};

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

function idToken(sub: string): string {
  return `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from(
    JSON.stringify({ sub })
  ).toString('base64url')}.sig`;
}

const fetchMock = vi.fn();

function respond(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  );
}

function sentForm(): URLSearchParams {
  return fetchMock.mock.calls[0][1].body as URLSearchParams;
}

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('createAppleClientSecret', () => {
  it('is an ES256 JWT for the client, issued by the team, that verifies with the key', () => {
    const now = new Date('2026-12-02T00:00:00Z');
    const secret = createAppleClientSecret(config, 'online.blindfoldchess.app', now);
    const [header, payload, signature] = secret.split('.');

    expect(decodePart(header)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(decodePart(payload)).toEqual({
      iss: 'TEAM123456',
      iat: now.getTime() / 1000,
      exp: now.getTime() / 1000 + 300,
      aud: 'https://appleid.apple.com',
      sub: 'online.blindfoldchess.app',
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url')
      )
    ).toBe(true);
  });
});

describe('Apple token API calls', () => {
  it('exchanges an authorization code and reads the account from the ID token', async () => {
    vi.stubGlobal('fetch', fetchMock);
    respond(200, { refresh_token: 'r-1', id_token: idToken('apple-sub-1') });

    const grant = await exchangeAppleAuthorizationCode(config, 'online.blindfoldchess.app', 'c-1');

    expect(grant).toEqual({ refreshToken: 'r-1', appleSub: 'apple-sub-1' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://appleid.apple.com/auth/token');
    expect(sentForm().get('grant_type')).toBe('authorization_code');
    expect(sentForm().get('client_id')).toBe('online.blindfoldchess.app');
    expect(sentForm().get('code')).toBe('c-1');
  });

  it('validates a refresh token and keeps the token it was given', async () => {
    vi.stubGlobal('fetch', fetchMock);
    respond(200, { access_token: 'a', id_token: idToken('apple-sub-2') });

    const grant = await validateAppleRefreshToken(config, config.servicesId, 'r-2');

    expect(grant).toEqual({ refreshToken: 'r-2', appleSub: 'apple-sub-2' });
    expect(sentForm().get('grant_type')).toBe('refresh_token');
  });

  it('reports a refused grant as AppleGrantRejectedError', async () => {
    vi.stubGlobal('fetch', fetchMock);
    respond(400, { error: 'invalid_grant' });

    await expect(validateAppleRefreshToken(config, config.servicesId, 'dead')).rejects.toThrow(
      AppleGrantRejectedError
    );
  });

  it('revokes a refresh token', async () => {
    vi.stubGlobal('fetch', fetchMock);
    respond(200, {});

    await revokeAppleRefreshToken(config, config.servicesId, 'r-3');

    expect(fetchMock.mock.calls[0][0]).toBe('https://appleid.apple.com/auth/revoke');
    expect(sentForm().get('token')).toBe('r-3');
    expect(sentForm().get('token_type_hint')).toBe('refresh_token');
  });

  it('counts a token Apple already considers dead as revoked', async () => {
    vi.stubGlobal('fetch', fetchMock);
    respond(400, { error: 'invalid_grant' });

    await expect(revokeAppleRefreshToken(config, config.servicesId, 'r-4')).resolves.toBe(
      undefined
    );
  });

  it('fails a revocation Apple refuses for any other reason', async () => {
    vi.stubGlobal('fetch', fetchMock);
    respond(401, { error: 'invalid_client' });

    await expect(revokeAppleRefreshToken(config, config.servicesId, 'r-5')).rejects.toThrow(
      'invalid_client'
    );
  });
});
