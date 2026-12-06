import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';
import { recordTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { DISPLAY_NAME_MAX_LENGTH } from '@/lib/users/profile-limits';

import { setUsername } from './setUsername';

const mockInsertValues = vi.fn();
const mockPlatformInsertValues = vi.fn();

vi.mock('@/lib/auth');

vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  const tx = {
    insert: (table: unknown) => ({
      values: (...args: unknown[]) =>
        table === schema.signupPlatforms
          ? mockPlatformInsertValues(...args)
          : mockInsertValues(...args),
    }),
  };
  return {
    ...schema,
    db: { transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) },
  };
});

const TEST_USER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

describe('setUsername', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockUserHasProfile.mockResolvedValue(false);
    mockInsertValues.mockResolvedValue(undefined);
    mockPlatformInsertValues.mockResolvedValue(undefined);
  });

  it('records the web as where the member registered', async () => {
    await setUsername({ acceptedTermsVersion: CURRENT_TERMS_VERSION, username: 'tester' });

    expect(mockPlatformInsertValues).toHaveBeenCalledWith({
      userId: TEST_USER_ID,
      platform: 'web',
    });
  });

  it('refuses to register without an acceptance of the terms', async () => {
    const result = await setUsername({ username: 'tester' });

    expect(result).toEqual({ error: 'terms_not_accepted' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('refuses an acceptance of a version that is no longer current', async () => {
    const result = await setUsername({ acceptedTermsVersion: '2000-01-01', username: 'tester' });

    expect(result).toEqual({ error: 'terms_version_mismatch' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('records the acceptance of the version the form showed', async () => {
    await setUsername({ acceptedTermsVersion: CURRENT_TERMS_VERSION, username: 'tester' });

    expect(recordTermsAcceptance).toHaveBeenCalledWith(
      TEST_USER_ID,
      CURRENT_TERMS_VERSION,
      'web',
      expect.anything()
    );
  });

  it('records no platform when the username is refused', async () => {
    const result = await setUsername({ acceptedTermsVersion: CURRENT_TERMS_VERSION, username: '' });

    expect(result).toEqual({ error: 'username_required' });
    expect(mockPlatformInsertValues).not.toHaveBeenCalled();
  });

  it('should create the profile with the chosen display name', async () => {
    const result = await setUsername({
      acceptedTermsVersion: CURRENT_TERMS_VERSION,
      username: 'tester',
      displayName: 'Tester',
    });

    expect(result).toEqual({ success: true });
    expect(mockInsertValues).toHaveBeenCalledWith({
      id: TEST_USER_ID,
      username: 'tester',
      displayName: 'Tester',
    });
  });

  it('should store an optional country as its uppercase code', async () => {
    const result = await setUsername({
      acceptedTermsVersion: CURRENT_TERMS_VERSION,
      username: 'tester',
      displayName: 'Tester',
      country: 'jp',
    });

    expect(result).toEqual({ success: true });
    expect(mockInsertValues).toHaveBeenCalledWith({
      id: TEST_USER_ID,
      username: 'tester',
      displayName: 'Tester',
      country: 'JP',
    });
  });

  it('should reject a code that is not a real country', async () => {
    const result = await setUsername({
      acceptedTermsVersion: CURRENT_TERMS_VERSION,
      username: 'tester',
      country: 'ZZ',
    });

    expect(result).toEqual({ error: 'invalid_country' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  describe('display name homoglyphs', () => {
    it('should reject a display name that disguises a reserved name', async () => {
      // "support" with a Cyrillic ѕ (U+0455) and о (U+043E).
      const displayName = `${String.fromCodePoint(0x0455)}upp${String.fromCodePoint(0x043e)}rt`;

      const result = await setUsername({
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        username: 'tester',
        displayName,
      });

      expect(result).toEqual({ error: 'display_name_impersonation' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should accept a display name written in a non-Latin script', async () => {
      const result = await setUsername({
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        username: 'tester',
        displayName: 'Алексей',
      });

      expect(result).toEqual({ success: true });
    });
  });

  describe('display name length', () => {
    // This action creates the profile, and it is the trust boundary: the setup
    // form's `maxLength` stops typing, not a request. A display name longer
    // than the limit used to be written straight through to the varchar(255)
    // column, leaving the user with a profile that `/mypage/profile` — which
    // does enforce the limit — rejected on their next save.
    it('should reject a display name longer than the limit', async () => {
      const result = await setUsername({
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        username: 'tester',
        displayName: 'a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1),
      });

      expect(result).toEqual({ error: 'display_name_too_long' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should accept a display name exactly at the limit', async () => {
      const displayName = 'a'.repeat(DISPLAY_NAME_MAX_LENGTH);

      const result = await setUsername({
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        username: 'tester',
        displayName,
      });

      expect(result).toEqual({ success: true });
      expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ displayName }));
    });

    // The length is measured after trimming, matching what is stored.
    it('should accept a display name that only exceeds the limit before trimming', async () => {
      const result = await setUsername({
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        username: 'tester',
        displayName: `  ${'a'.repeat(DISPLAY_NAME_MAX_LENGTH)}  `,
      });

      expect(result).toEqual({ success: true });
      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({ displayName: 'a'.repeat(DISPLAY_NAME_MAX_LENGTH) })
      );
    });

    // An omitted display name falls back to the username, which
    // `validateUsername` caps at 20 characters — so the fallback can never
    // trip the check.
    it('should fall back to the username when no display name is given', async () => {
      const result = await setUsername({
        acceptedTermsVersion: CURRENT_TERMS_VERSION,
        username: 'tester',
      });

      expect(result).toEqual({ success: true });
      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({ displayName: 'tester' })
      );
    });
  });
});
