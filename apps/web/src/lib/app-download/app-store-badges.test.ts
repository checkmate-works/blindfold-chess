import { describe, expect, it } from 'vitest';

import { APP_STORE_BADGES, findAppStoreBadge } from './app-store-badges';

describe('findAppStoreBadge', () => {
  it('returns the badge whose file the path names', () => {
    expect(findAppStoreBadge('/badges/app-store-download-ja.svg')).toBe(APP_STORE_BADGES.ja);
  });

  it('returns undefined for any other image', () => {
    expect(findAppStoreBadge('/images/diagram.svg')).toBeUndefined();
    expect(
      findAppStoreBadge('https://example.com/badges/app-store-download-en.svg')
    ).toBeUndefined();
  });
});
