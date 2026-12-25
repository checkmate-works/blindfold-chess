import type { User } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { makeAuthUser, makeUser } from '../__test-helpers__/admin-users-mocks';
import { getSignupMethod } from './signup-methods';

describe('getSignupMethod', () => {
  it('returns "google" when app_metadata.provider is google', () => {
    const user = makeAuthUser({ app_metadata: { provider: 'google' } });
    expect(getSignupMethod(user)).toBe('google');
  });

  it('returns "email" when app_metadata.provider is email', () => {
    const user = makeAuthUser({ app_metadata: { provider: 'email' } });
    expect(getSignupMethod(user)).toBe('email');
  });

  it('returns "unknown" when app_metadata.provider is missing and no identities', () => {
    const user = makeAuthUser({ app_metadata: {} });
    expect(getSignupMethod(user)).toBe('unknown');
  });

  it('falls back to identities[0].provider when app_metadata.provider is missing', () => {
    const user = makeAuthUser({
      app_metadata: {},
      identities: [{ provider: 'google' }] as User['identities'],
    });
    expect(getSignupMethod(user)).toBe('google');
  });

  it('returns "unknown" for unrecognised providers (e.g., github)', () => {
    const user = makeAuthUser({ app_metadata: { provider: 'github' } });
    expect(getSignupMethod(user)).toBe('unknown');
  });

  it('prefers app_metadata.provider over identities[0].provider', () => {
    const user = makeAuthUser({
      app_metadata: { provider: 'email' },
      identities: [{ provider: 'google' }] as User['identities'],
    });
    expect(getSignupMethod(user)).toBe('email');
  });

  it('should return "google" when app_metadata.provider is "google"', async () => {
    const user = makeUser('u1', { appMetadataProvider: 'google' });
    expect(getSignupMethod(user as never)).toBe('google');
  });

  it('should return "email" when app_metadata.provider is "email"', async () => {
    const user = makeUser('u1', { appMetadataProvider: 'email' });
    expect(getSignupMethod(user as never)).toBe('email');
  });

  it('should return "apple" when app_metadata.provider is "apple"', async () => {
    const user = makeUser('u1', { appMetadataProvider: 'apple' });
    expect(getSignupMethod(user as never)).toBe('apple');
  });

  it('should return "unknown" for an unrecognized provider like "github"', async () => {
    const user = makeUser('u1', { appMetadataProvider: 'github' });
    expect(getSignupMethod(user as never)).toBe('unknown');
  });

  it('should return "unknown" when app_metadata.provider is an empty string', async () => {
    const user = makeUser('u1', { appMetadataProvider: '' });
    expect(getSignupMethod(user as never)).toBe('unknown');
  });

  it('should fall back to identities[0].provider when app_metadata is missing', async () => {
    const user = makeUser('u1', {
      appMetadataMissing: true,
      identityProviders: ['google'],
    });
    expect(getSignupMethod(user as never)).toBe('google');
  });

  it('should fall back to identities[0].provider when app_metadata has no provider key', async () => {
    // app_metadata exists as {} (no provider key) — falls through to identities
    const user = makeUser('u1', {
      appMetadataProvider: undefined,
      identityProviders: ['email'],
    });
    expect(getSignupMethod(user as never)).toBe('email');
  });

  it('should return "unknown" when both app_metadata and identities are missing', async () => {
    const user = makeUser('u1', { appMetadataMissing: true, noIdentities: true });
    expect(getSignupMethod(user as never)).toBe('unknown');
  });

  it('should return "unknown" when identities array is present but empty', async () => {
    const user = makeUser('u1', { appMetadataMissing: true, identityProviders: [] });
    expect(getSignupMethod(user as never)).toBe('unknown');
  });

  it('should return "unknown" defensively when app_metadata is null', async () => {
    const user = makeUser('u1', { appMetadataNull: true, noIdentities: true });
    expect(getSignupMethod(user as never)).toBe('unknown');
  });

  it('should return "unknown" when identities[0].provider is an unrecognized string', async () => {
    const user = makeUser('u1', {
      appMetadataMissing: true,
      identityProviders: ['facebook'],
    });
    expect(getSignupMethod(user as never)).toBe('unknown');
  });

  it('should prefer app_metadata.provider over identities[0].provider when both are set', async () => {
    const user = makeUser('u1', {
      appMetadataProvider: 'google',
      identityProviders: ['email'],
    });
    expect(getSignupMethod(user as never)).toBe('google');
  });
});
