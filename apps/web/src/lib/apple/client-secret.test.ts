import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { APPLE_CLIENT_SECRET_MAX_TTL_SECONDS, signAppleClientSecret } from './client-secret';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const key = {
  teamId: 'TEAM123456',
  keyId: 'KEY1234567',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

describe('signAppleClientSecret', () => {
  it('signs a verifiable ES256 JWT that expires after the given lifetime', () => {
    const now = new Date('2026-12-02T00:00:00Z');
    const secret = signAppleClientSecret(key, 'online.blindfoldchess.web', {
      now,
      ttlSeconds: 180 * 24 * 60 * 60,
    });
    const [header, payload, signature] = secret.split('.');

    expect(decodePart(header!)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    const iat = now.getTime() / 1000;
    expect(decodePart(payload!)).toEqual({
      iss: 'TEAM123456',
      iat,
      exp: iat + 180 * 24 * 60 * 60,
      aud: 'https://appleid.apple.com',
      sub: 'online.blindfoldchess.web',
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature!, 'base64url')
      )
    ).toBe(true);
  });

  it("refuses a lifetime past Apple's six-month limit", () => {
    expect(() =>
      signAppleClientSecret(key, 'x', { ttlSeconds: APPLE_CLIENT_SECRET_MAX_TTL_SECONDS + 1 })
    ).toThrow(RangeError);
  });
});
