import type { UserIdentity } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppleSignInConfig } from './config';
import {
  appleSubjectsOf,
  rememberAppleAuthorizationCode,
  rememberAppleRefreshToken,
  revokeAppleTokens,
} from './refresh-tokens';
import { AppleGrantRejectedError } from './token-api';

vi.mock('server-only', () => ({}));

const mockExchange = vi.fn();
const mockValidate = vi.fn();
const mockRevoke = vi.fn();

vi.mock('./token-api', async (importActual) => ({
  ...(await importActual<typeof import('./token-api')>()),
  exchangeAppleAuthorizationCode: (...args: unknown[]) => mockExchange(...args),
  validateAppleRefreshToken: (...args: unknown[]) => mockValidate(...args),
  revokeAppleRefreshToken: (...args: unknown[]) => mockRevoke(...args),
}));

const mockOnConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
const mockValues = vi.fn(() => ({ onConflictDoUpdate: mockOnConflictDoUpdate }));
const mockSelectWhere = vi.fn();
const mockDeleteWhere = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/db', () => ({
  appleRefreshTokens: { userId: 'user_id', appleSub: 'apple_sub', clientId: 'client_id' },
  db: {
    insert: () => ({ values: mockValues }),
    select: () => ({ from: () => ({ where: mockSelectWhere }) }),
    delete: () => ({ where: mockDeleteWhere }),
  },
}));

const config: AppleSignInConfig = {
  teamId: 'TEAM',
  keyId: 'KEY',
  privateKey: 'unused',
  servicesId: 'online.blindfoldchess.web',
};

function identity(provider: string, sub: string): UserIdentity {
  return {
    id: sub,
    identity_id: `${provider}-${sub}`,
    user_id: 'user-1',
    provider,
    identity_data: { sub },
  } as UserIdentity;
}

const identities = [identity('google', 'g-1'), identity('apple', 'apple-sub')];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('appleSubjectsOf', () => {
  it('lists the Apple accounts only', () => {
    expect(appleSubjectsOf(identities)).toEqual(new Set(['apple-sub']));
    expect(appleSubjectsOf(undefined)).toEqual(new Set());
  });
});

describe('rememberAppleRefreshToken', () => {
  it("keeps a browser token for the web's Services ID once Apple names the user's account", async () => {
    mockValidate.mockResolvedValue({ refreshToken: 'r', appleSub: 'apple-sub' });

    const outcome = await rememberAppleRefreshToken({
      userId: 'user-1',
      identities,
      refreshToken: 'r',
      config,
    });

    expect(outcome).toBe('stored');
    expect(mockValidate).toHaveBeenCalledWith(config, 'online.blindfoldchess.web', 'r');
    expect(mockValues).toHaveBeenCalledWith({
      userId: 'user-1',
      appleSub: 'apple-sub',
      clientId: 'online.blindfoldchess.web',
      refreshToken: 'r',
    });
  });

  it("refuses a token of an Apple account that is not the user's", async () => {
    mockValidate.mockResolvedValue({ refreshToken: 'r', appleSub: 'someone-else' });

    const outcome = await rememberAppleRefreshToken({
      userId: 'user-1',
      identities,
      refreshToken: 'r',
      config,
    });

    expect(outcome).toBe('notOwnIdentity');
    expect(mockValues).not.toHaveBeenCalled();
  });

  it('keeps nothing and calls nobody without a configured key', async () => {
    const outcome = await rememberAppleRefreshToken({
      userId: 'user-1',
      identities,
      refreshToken: 'r',
      config: null,
    });

    expect(outcome).toBe('notConfigured');
    expect(mockValidate).not.toHaveBeenCalled();
  });

  it('reports a token Apple refuses', async () => {
    mockValidate.mockRejectedValue(new AppleGrantRejectedError('invalid_grant'));

    await expect(
      rememberAppleRefreshToken({ userId: 'user-1', identities, refreshToken: 'r', config })
    ).resolves.toBe('rejected');
  });
});

describe('rememberAppleAuthorizationCode', () => {
  it("exchanges the app's code for the bundle ID and keeps the refresh token", async () => {
    mockExchange.mockResolvedValue({ refreshToken: 'r-app', appleSub: 'apple-sub' });

    const outcome = await rememberAppleAuthorizationCode({
      userId: 'user-1',
      identities,
      authorizationCode: 'code',
      config,
    });

    expect(outcome).toBe('stored');
    expect(mockExchange).toHaveBeenCalledWith(config, 'online.blindfoldchess.app', 'code');
    expect(mockValues).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 'online.blindfoldchess.app', refreshToken: 'r-app' })
    );
  });
});

describe('revokeAppleTokens', () => {
  const rows = [
    {
      userId: 'user-1',
      appleSub: 'apple-sub',
      clientId: 'online.blindfoldchess.app',
      refreshToken: 'a',
    },
    {
      userId: 'user-1',
      appleSub: 'apple-sub',
      clientId: 'online.blindfoldchess.web',
      refreshToken: 'b',
    },
  ];

  it('revokes every kept token with the client that received it and deletes the rows', async () => {
    mockSelectWhere.mockResolvedValue(rows);
    mockRevoke.mockResolvedValue(undefined);

    await expect(revokeAppleTokens('user-1', { config })).resolves.toEqual({ revoked: 2 });

    expect(mockRevoke).toHaveBeenCalledWith(config, 'online.blindfoldchess.app', 'a');
    expect(mockRevoke).toHaveBeenCalledWith(config, 'online.blindfoldchess.web', 'b');
    expect(mockDeleteWhere).toHaveBeenCalledTimes(2);
  });

  it('does nothing when no token is kept, even without a configured key', async () => {
    mockSelectWhere.mockResolvedValue([]);

    await expect(revokeAppleTokens('user-1', { config: null })).resolves.toEqual({ revoked: 0 });
  });

  it('throws when tokens are kept but no key is configured', async () => {
    mockSelectWhere.mockResolvedValue(rows);

    await expect(revokeAppleTokens('user-1', { config: null })).rejects.toThrow('not configured');
  });

  it('tries every token, keeps the row that failed, and throws', async () => {
    mockSelectWhere.mockResolvedValue(rows);
    mockRevoke.mockRejectedValueOnce(new Error('fetch failed')).mockResolvedValueOnce(undefined);

    await expect(revokeAppleTokens('user-1', { config })).rejects.toThrow('could not be revoked');
    expect(mockRevoke).toHaveBeenCalledTimes(2);
    expect(mockDeleteWhere).toHaveBeenCalledTimes(1);
  });
});
