import { describe, expect, it } from 'vitest';

import { galleryHref, parseMineOnly } from './gallery-href';

describe('galleryHref', () => {
  it('leaves the defaults out of the address', () => {
    expect(galleryHref({ sort: 'new', mineOnly: false })).toBe('/games/shared');
  });

  it('carries the order, the filter and the page together', () => {
    expect(galleryHref({ sort: 'strong', mineOnly: true }, 2)).toBe(
      '/games/shared?sort=strong&mine=1&page=2'
    );
  });
});

describe('parseMineOnly', () => {
  it('reads only the value the gallery writes', () => {
    expect(parseMineOnly('1')).toBe(true);
    expect(parseMineOnly(undefined)).toBe(false);
    expect(parseMineOnly('0')).toBe(false);
    expect(parseMineOnly(['1', '1'])).toBe(false);
  });
});
