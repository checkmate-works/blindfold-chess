import { describe, expect, it } from 'vitest';

import { isPublishedRow } from './is-published-row';

describe('isPublishedRow', () => {
  it.each([new Date('2026-12-01T00:00:00Z'), '2026-12-01T00:00:00Z'])(
    'is true of a published row with a date (%s)',
    (publishedAt) => {
      expect(isPublishedRow({ status: 'published', publishedAt })).toBe(true);
    }
  );

  it('is false of a draft that kept its date, and of a published row without one', () => {
    expect(isPublishedRow({ status: 'draft', publishedAt: '2026-12-01T00:00:00Z' })).toBe(false);
    expect(isPublishedRow({ status: 'published', publishedAt: null })).toBe(false);
    expect(isPublishedRow({ status: null, publishedAt: null })).toBe(false);
  });
});
