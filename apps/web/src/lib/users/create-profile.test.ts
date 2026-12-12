import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile as mockUserHasProfile } from '@/lib/__mocks__/auth';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';
import { recordDeemedTermsAcceptance, recordTermsAcceptance } from '@/lib/legal/terms-acceptance';

import { createProfileForUser } from './create-profile';

const mockProfileInsertValues = vi.fn();
const mockTransaction = vi.fn();
const tx = {
  insert: () => ({ values: (...args: unknown[]) => mockProfileInsertValues(...args) }),
};

vi.mock('@/lib/auth');
vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  return {
    ...schema,
    db: {
      transaction: (fn: (t: typeof tx) => Promise<unknown>) => {
        mockTransaction();
        return fn(tx);
      },
    },
  };
});

const USER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const WEB = { withoutAcceptance: 'refuse' } as const;
const MOBILE = { withoutAcceptance: 'deem' } as const;

describe('createProfileForUser terms acceptance', () => {
  beforeEach(() => {
    mockUserHasProfile.mockResolvedValue(false);
    mockProfileInsertValues.mockResolvedValue(undefined);
  });

  describe('on the web, where acceptance is required', () => {
    it('refuses to register without an acceptance, before touching the database', async () => {
      const result = await createProfileForUser(USER_ID, { username: 'tester' }, 'web', WEB);

      expect(result).toEqual({ error: 'terms_not_accepted' });
      expect(mockUserHasProfile).not.toHaveBeenCalled();
      expect(mockTransaction).not.toHaveBeenCalled();
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
    });

    it('refuses when the version shown is not the current one', async () => {
      const result = await createProfileForUser(
        USER_ID,
        { username: 'tester', acceptedTermsVersion: '2000-01-01' },
        'web',
        WEB
      );

      expect(result).toEqual({ error: 'terms_version_mismatch' });
      expect(mockTransaction).not.toHaveBeenCalled();
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
    });

    it('records the acceptance in the same transaction as the profile', async () => {
      const result = await createProfileForUser(
        USER_ID,
        { username: 'tester', acceptedTermsVersion: CURRENT_TERMS_VERSION },
        'web',
        WEB
      );

      expect(result).toEqual({ success: true });
      expect(mockTransaction).toHaveBeenCalledTimes(1);
      expect(mockProfileInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({ id: USER_ID, username: 'tester' })
      );
      expect(recordTermsAcceptance).toHaveBeenCalledWith(USER_ID, CURRENT_TERMS_VERSION, 'web', tx);
    });

    it('records no acceptance when the username is refused', async () => {
      const result = await createProfileForUser(
        USER_ID,
        { username: '', acceptedTermsVersion: CURRENT_TERMS_VERSION },
        'web',
        WEB
      );

      expect(result).toEqual({ error: 'username_required' });
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
    });
  });

  describe('on mobile, where a registration without an agreement is deemed to accept', () => {
    it('records a deemed acceptance when the app sends none', async () => {
      const result = await createProfileForUser(USER_ID, { username: 'tester' }, 'ios', MOBILE);

      expect(result).toEqual({ success: true });
      expect(mockProfileInsertValues).toHaveBeenCalled();
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
      expect(recordDeemedTermsAcceptance).toHaveBeenCalledWith(USER_ID, 'ios', tx);
    });

    it('records a deemed acceptance, never an explicit one, for a version other than the current one', async () => {
      const result = await createProfileForUser(
        USER_ID,
        { username: 'tester', acceptedTermsVersion: '2000-01-01' },
        'ios',
        MOBILE
      );

      expect(result).toEqual({ success: true });
      expect(mockProfileInsertValues).toHaveBeenCalled();
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
      expect(recordDeemedTermsAcceptance).toHaveBeenCalledWith(USER_ID, 'ios', tx);
    });

    it('records an explicit acceptance of the current version with the profile', async () => {
      const result = await createProfileForUser(
        USER_ID,
        { username: 'tester', acceptedTermsVersion: CURRENT_TERMS_VERSION },
        'android',
        MOBILE
      );

      expect(result).toEqual({ success: true });
      expect(recordTermsAcceptance).toHaveBeenCalledWith(
        USER_ID,
        CURRENT_TERMS_VERSION,
        'android',
        tx
      );
      expect(recordDeemedTermsAcceptance).not.toHaveBeenCalled();
    });
  });
});
