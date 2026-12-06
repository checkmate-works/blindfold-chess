import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';
import { recordTermsAcceptance, requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';

import { acceptTerms } from './acceptTerms';

vi.mock('@/lib/auth');
vi.mock('@/lib/security/rate-limit');
vi.mock('@/lib/legal/terms-acceptance');

const USER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

describe('acceptTerms', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: USER_ID } });
    vi.mocked(recordTermsAcceptance).mockResolvedValue('recorded');
  });

  it('records the version the prompt showed, from the web', async () => {
    const result = await acceptTerms(CURRENT_TERMS_VERSION);

    expect(result).toEqual({ success: true });
    expect(recordTermsAcceptance).toHaveBeenCalledWith(USER_ID, CURRENT_TERMS_VERSION, 'web');
  });

  it('answers termsVersionMismatch when the version shown is no longer current', async () => {
    vi.mocked(recordTermsAcceptance).mockResolvedValue('versionMismatch');

    const result = await acceptTerms('2000-01-01');

    expect(result).toEqual({ error: 'termsVersionMismatch' });
  });

  it('is not itself gated on having accepted the terms', async () => {
    await acceptTerms(CURRENT_TERMS_VERSION);

    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
  });

  it('refuses a member without a profile and records nothing', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);

    const result = await acceptTerms(CURRENT_TERMS_VERSION);

    expect(result).toEqual({ error: 'profileRequired' });
    expect(recordTermsAcceptance).not.toHaveBeenCalled();
  });

  it.each(['signInRequired', 'banned', 'rateLimited'])(
    'passes the guard refusal %s through and records nothing',
    async (error) => {
      mockAuthenticateAndGuard.mockResolvedValue({ error });

      const result = await acceptTerms(CURRENT_TERMS_VERSION);

      expect(result).toEqual({ error });
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
    }
  );
});
