import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser as mockGetOptionalUser } from '@/lib/__mocks__/auth';

const mockCookieGet = vi.fn();
const mockCookieSet = vi.fn();

vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: mockCookieGet, set: mockCookieSet }),
}));

vi.mock('@/lib/auth');

vi.mock('@/config', () => ({ IS_LOCAL_DEV: false }));

const {
  VISITOR_COOKIE_MAX_AGE_SEC,
  VISITOR_COOKIE_NAME,
  ensureVisitorHash,
  getAnonymousViewerHash,
  hashVisitorToken,
  readVisitorHash,
} = await import('./visitor');

const VALID_TOKEN = 'A'.repeat(21) + '-_' + 'z'.repeat(20); // 43 base64url chars
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function setCookie(value: string | undefined) {
  mockCookieGet.mockImplementation((name: string) =>
    name === VISITOR_COOKIE_NAME && value !== undefined ? { name, value } : undefined
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetOptionalUser.mockResolvedValue(null);
  setCookie(undefined);
});

describe('hashVisitorToken', () => {
  it('is the SHA-256 hex of the token, so the stored value cannot be replayed as a cookie', () => {
    expect(hashVisitorToken(VALID_TOKEN)).toBe(sha256(VALID_TOKEN));
    expect(hashVisitorToken(VALID_TOKEN)).toHaveLength(64);
  });
});

describe('readVisitorHash', () => {
  it('hashes a well-formed cookie token', async () => {
    setCookie(VALID_TOKEN);
    expect(await readVisitorHash()).toBe(sha256(VALID_TOKEN));
  });

  it('answers null without a cookie', async () => {
    expect(await readVisitorHash()).toBeNull();
  });

  it.each([
    ['too short', 'a'.repeat(42)],
    ['too long', 'a'.repeat(44)],
    ['non-base64url characters', 'a'.repeat(42) + '='],
    ['empty', ''],
  ])('ignores a malformed cookie (%s)', async (_label, value) => {
    setCookie(value);
    expect(await readVisitorHash()).toBeNull();
  });

  it('never writes the cookie', async () => {
    setCookie(VALID_TOKEN);
    await readVisitorHash();
    expect(mockCookieSet).not.toHaveBeenCalled();
  });
});

describe('getAnonymousViewerHash', () => {
  it('answers the visitor hash when nobody is signed in', async () => {
    setCookie(VALID_TOKEN);
    expect(await getAnonymousViewerHash()).toBe(sha256(VALID_TOKEN));
  });

  it('answers null for a signed-in member even when the browser carries a visitor cookie', async () => {
    setCookie(VALID_TOKEN);
    mockGetOptionalUser.mockResolvedValue({ id: 'member-1' });
    expect(await getAnonymousViewerHash()).toBeNull();
  });

  it('answers null without a cookie and without asking for the session', async () => {
    expect(await getAnonymousViewerHash()).toBeNull();
    expect(mockGetOptionalUser).not.toHaveBeenCalled();
  });
});

describe('ensureVisitorHash', () => {
  it('reuses a valid cookie without re-setting it', async () => {
    setCookie(VALID_TOKEN);
    expect(await ensureVisitorHash()).toBe(sha256(VALID_TOKEN));
    // Setting a cookie in a Server Action re-renders the whole page; an
    // existing visitor must not pay that on every like.
    expect(mockCookieSet).not.toHaveBeenCalled();
  });

  it('issues a fresh 43-char token when there is no cookie and returns its hash', async () => {
    const hash = await ensureVisitorHash();

    expect(mockCookieSet).toHaveBeenCalledTimes(1);
    const [name, token] = mockCookieSet.mock.calls[0] as [string, string];
    expect(name).toBe(VISITOR_COOKIE_NAME);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toBe(sha256(token));
  });

  it('issues the cookie as httpOnly, lax, secure, site-wide, for 365 days', async () => {
    await ensureVisitorHash();

    expect(mockCookieSet.mock.calls[0][2]).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      maxAge: VISITOR_COOKIE_MAX_AGE_SEC,
    });
    expect(VISITOR_COOKIE_MAX_AGE_SEC).toBe(365 * 24 * 60 * 60);
  });

  it('ignores a malformed cookie and issues a new token in its place', async () => {
    setCookie('hand-made-id');

    const hash = await ensureVisitorHash();

    expect(mockCookieSet).toHaveBeenCalledTimes(1);
    const token = mockCookieSet.mock.calls[0][1] as string;
    expect(token).not.toBe('hand-made-id');
    expect(hash).toBe(sha256(token));
    expect(hash).not.toBe(sha256('hand-made-id'));
  });

  it('issues a different token each time', async () => {
    await ensureVisitorHash();
    await ensureVisitorHash();
    expect(mockCookieSet.mock.calls[0][1]).not.toBe(mockCookieSet.mock.calls[1][1]);
  });
});
