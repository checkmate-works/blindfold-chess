import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

const order: string[] = [];

const mockCheckEmailRateLimitGuard = vi.fn();
vi.mock('@/lib/security/rate-limit-ip', () => ({
  EMAIL_RATE_LIMITS: { signUp: { maxRequests: 5, windowMs: 3_600_000 } },
  checkEmailRateLimitGuard: (...args: unknown[]) => {
    order.push('rateLimit');
    return mockCheckEmailRateLimitGuard(...args);
  },
}));

// Rows returned by the discardable-registrations query.
let mockDiscardable: { id: string }[] = [];
const mockExecute = vi.fn((query: SQL) => {
  const text = render(query);
  if (text.includes('pg_advisory_xact_lock')) {
    order.push('lock');
    return Promise.resolve([]);
  }
  order.push('find');
  return Promise.resolve(mockDiscardable);
});
const mockTransaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
  order.push('begin');
  const result = await callback({ execute: mockExecute });
  order.push('commit');
  return result;
});

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    transaction: (callback: (tx: unknown) => Promise<unknown>) => mockTransaction(callback),
  },
}));

const mockDeleteUser = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        deleteUser: (...args: unknown[]) => {
          order.push(`delete:${String(args[0])}`);
          return mockDeleteUser(...args);
        },
      },
    },
  }),
}));

vi.mock('@/lib/sentry/capture-error');

const { registerEmailAccount } = await import('./email-sign-up');

const mockSignUp = vi.fn((..._args: unknown[]) => {
  order.push('signUp');
  return mockSignUpResult;
});
let mockSignUpResult: unknown;
const supabase = { auth: { signUp: mockSignUp } } as unknown as Parameters<
  typeof registerEmailAccount
>[0];

const input = {
  email: 'Someone@Example.com ',
  password: 'password123',
  emailRedirectTo: 'https://example.test/auth/callback',
};

function render(query: SQL): string {
  return new PgDialect().sqlToQuery(query).sql.replace(/\s+/g, ' ');
}

function findQuery(): { text: string; params: unknown[] } {
  const call = mockExecute.mock.calls.find(
    ([query]) => !render(query).includes('pg_advisory_xact_lock')
  );
  if (!call) throw new Error('the discardable-registrations query was not issued');
  const { sql, params } = new PgDialect().sqlToQuery(call[0]);
  return { text: sql.replace(/\s+/g, ' '), params };
}

describe('registerEmailAccount', () => {
  beforeEach(() => {
    order.length = 0;
    mockDiscardable = [];
    mockCheckEmailRateLimitGuard.mockResolvedValue(null);
    mockDeleteUser.mockResolvedValue({ data: {}, error: null });
    mockSignUpResult = Promise.resolve({ data: { user: { id: 'new-user-id' } }, error: null });
  });

  it('deletes the unconfirmed registrations of the address before signing up again', async () => {
    mockDiscardable = [{ id: 'old-1' }, { id: 'old-2' }];

    const result = await registerEmailAccount(supabase, input);

    expect(result).toEqual({ ok: true, userId: 'new-user-id' });
    expect(order).toEqual([
      'rateLimit',
      'begin',
      'lock',
      'find',
      'delete:old-1',
      'delete:old-2',
      'signUp',
      'commit',
    ]);
    // Hard delete: no second argument (a soft delete would keep the user).
    expect(mockDeleteUser).toHaveBeenCalledWith('old-1');
    expect(mockDeleteUser.mock.calls.every((call) => call.length === 1)).toBe(true);
  });

  it('signs up without deleting anything when the address has no unconfirmed registration', async () => {
    const result = await registerEmailAccount(supabase, input);

    expect(result).toEqual({ ok: true, userId: 'new-user-id' });
    expect(mockDeleteUser).not.toHaveBeenCalled();
    expect(order).toEqual(['rateLimit', 'begin', 'lock', 'find', 'signUp', 'commit']);
  });

  it('passes the password, redirect and metadata to signUp', async () => {
    await registerEmailAccount(supabase, { ...input, data: { signup_client: 'mobile' } });

    expect(mockSignUp).toHaveBeenCalledWith({
      email: input.email,
      password: input.password,
      options: { emailRedirectTo: input.emailRedirectTo, data: { signup_client: 'mobile' } },
    });
  });

  it('fails with signUpFailed and does not sign up when a registration cannot be deleted', async () => {
    mockDiscardable = [{ id: 'old-1' }];
    mockDeleteUser.mockResolvedValue({ data: null, error: new Error('boom') });

    const result = await registerEmailAccount(supabase, input);

    expect(result).toEqual({ ok: false, error: 'signUpFailed' });
    expect(mockSignUp).not.toHaveBeenCalled();
    expect(captureError).toHaveBeenCalled();
  });

  it('fails with signUpFailed and does not sign up when the deletion throws', async () => {
    mockDiscardable = [{ id: 'old-1' }];
    mockDeleteUser.mockRejectedValue(new Error('timeout'));

    const result = await registerEmailAccount(supabase, input);

    expect(result).toEqual({ ok: false, error: 'signUpFailed' });
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('answers rateLimited without reading or changing anything when the address bucket is full', async () => {
    mockCheckEmailRateLimitGuard.mockResolvedValue({ error: 'rateLimited' });

    const result = await registerEmailAccount(supabase, input);

    expect(result).toEqual({ ok: false, error: 'rateLimited' });
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockDeleteUser).not.toHaveBeenCalled();
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('consumes the per-address sign-up bucket', async () => {
    await registerEmailAccount(supabase, input);

    expect(mockCheckEmailRateLimitGuard).toHaveBeenCalledWith(input.email, 'signUp', {
      maxRequests: 5,
      windowMs: 3_600_000,
    });
  });

  it('maps weak_password to password:weak', async () => {
    mockSignUpResult = Promise.resolve({
      data: { user: null },
      error: { code: 'weak_password', message: 'weak' },
    });

    expect(await registerEmailAccount(supabase, input)).toEqual({
      ok: false,
      error: 'password:weak',
    });
  });

  it('maps any other signUp error to signUpFailed', async () => {
    mockSignUpResult = Promise.resolve({
      data: { user: null },
      error: { code: 'user_already_exists', message: 'exists' },
    });

    expect(await registerEmailAccount(supabase, input)).toEqual({
      ok: false,
      error: 'signUpFailed',
    });
  });

  it('returns a null userId when signUp returns no user', async () => {
    mockSignUpResult = Promise.resolve({ data: { user: null }, error: null });

    expect(await registerEmailAccount(supabase, input)).toEqual({ ok: true, userId: null });
  });

  it('locks on the normalised address', async () => {
    await registerEmailAccount(supabase, input);

    const lock = mockExecute.mock.calls
      .map(([query]) => new PgDialect().sqlToQuery(query))
      .find((query) => query.sql.includes('pg_advisory_xact_lock'));
    expect(lock?.sql).toContain('hashtext(');
    expect(lock?.params).toEqual(['email-sign-up:someone@example.com']);
  });

  describe('which registrations count as discardable', () => {
    beforeEach(async () => {
      await registerEmailAccount(supabase, input);
    });

    it('matches the address case-insensitively', () => {
      const { text, params } = findQuery();
      expect(text).toContain('lower(u.email) = $1');
      expect(params).toEqual(['someone@example.com']);
    });

    it('keeps confirmed accounts', () => {
      expect(findQuery().text).toContain('u.email_confirmed_at is null');
    });

    it('keeps accounts that have ever signed in', () => {
      expect(findQuery().text).toContain('u.last_sign_in_at is null');
    });

    it('keeps banned registrations, so a ban on the address is not lifted', () => {
      expect(findQuery().text).toContain('u.banned_until is null');
    });

    it('keeps soft-deleted accounts', () => {
      expect(findQuery().text).toContain('u.deleted_at is null');
    });

    it('keeps invited users', () => {
      expect(findQuery().text).toContain('u.invited_at is null');
    });

    it('keeps SSO and anonymous users', () => {
      const { text } = findQuery();
      expect(text).toContain('u.is_sso_user is not true');
      expect(text).toContain('u.is_anonymous is not true');
    });

    it('keeps users with any identity other than email', () => {
      expect(findQuery().text).toContain(
        "not exists ( select 1 from auth.identities i where i.user_id = u.id and i.provider <> 'email' )"
      );
    });

    it('keeps users that have a profile', () => {
      expect(findQuery().text).toContain(
        'not exists ( select 1 from public.profiles p where p.id = u.id )'
      );
    });

    it('takes no row locks, since the Auth server writes the same rows', () => {
      expect(findQuery().text).not.toMatch(/for (update|share)/i);
    });
  });
});
