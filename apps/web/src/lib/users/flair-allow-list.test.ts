import { describe, expect, it } from 'vitest';

import { isAllowedFlair } from './flair-allow-list';

describe('isAllowedFlair', () => {
  it('accepts an emoji the picker offers, in any skin tone', () => {
    expect(isAllowedFlair('♟️')).toBe(true);
    expect(isAllowedFlair('🔥')).toBe(true);
    expect(isAllowedFlair('👍')).toBe(true);
    expect(isAllowedFlair('👍🏽')).toBe(true);
  });

  it('refuses the excluded emoji, in every skin tone', () => {
    for (const flair of ['🖕', '🖕🏿', '🍆', '🍑', '💦', '👅']) {
      expect(isAllowedFlair(flair)).toBe(false);
    }
  });

  it('refuses anything that is not exactly one emoji of the set', () => {
    expect(isAllowedFlair('hello')).toBe(false);
    expect(isAllowedFlair('🔥🔥')).toBe(false);
    expect(isAllowedFlair(' 🔥')).toBe(false);
    expect(isAllowedFlair('')).toBe(false);
  });
});
