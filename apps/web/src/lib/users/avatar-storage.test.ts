import { describe, expect, it } from 'vitest';

import { avatarObjectPathFromUrl } from './avatar-storage';

const BASE = 'https://project.supabase.co/storage/v1/object/public/avatars';

describe('avatarObjectPathFromUrl', () => {
  it('names the canonical object of a current upload, without the cache-busting query', () => {
    expect(avatarObjectPathFromUrl('u1', `${BASE}/u1/avatar.webp?t=1700000000`)).toBe(
      'u1/avatar.webp'
    );
  });

  it('keeps the original extension of an upload made before the fixed name', () => {
    expect(avatarObjectPathFromUrl('u1', `${BASE}/u1/avatar.png?t=1`)).toBe('u1/avatar.png');
    expect(avatarObjectPathFromUrl('u1', `${BASE}/u1/avatar.jpg`)).toBe('u1/avatar.jpg');
  });

  it("refuses a URL that names another member's folder", () => {
    expect(avatarObjectPathFromUrl('u1', `${BASE}/u2/avatar.webp`)).toBeNull();
  });

  it('refuses a nested path, an empty file name and a URL outside the bucket', () => {
    expect(avatarObjectPathFromUrl('u1', `${BASE}/u1/sub/avatar.webp`)).toBeNull();
    expect(avatarObjectPathFromUrl('u1', `${BASE}/u1/`)).toBeNull();
    expect(avatarObjectPathFromUrl('u1', 'https://example.com/u1/avatar.webp')).toBeNull();
  });

  it('refuses a percent-encoded slash that would reach a nested path', () => {
    expect(avatarObjectPathFromUrl('u1', `${BASE}/u1/..%2Fu2%2Favatar.webp`)).toBeNull();
  });

  it('refuses a value that is not a URL', () => {
    expect(avatarObjectPathFromUrl('u1', 'not a url')).toBeNull();
  });
});
