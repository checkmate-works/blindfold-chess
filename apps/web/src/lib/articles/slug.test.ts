import { describe, expect, it } from 'vitest';

import { generateMemberArticleSlug } from './slug';

describe('generateMemberArticleSlug', () => {
  it('makes 16 lowercase hex characters, which no editorial slug derived from a title looks like', () => {
    expect(generateMemberArticleSlug()).toMatch(/^[0-9a-f]{16}$/);
  });

  it('makes a different slug on each call', () => {
    const slugs = new Set(Array.from({ length: 50 }, () => generateMemberArticleSlug()));
    expect(slugs.size).toBe(50);
  });
});
