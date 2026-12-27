import { describe, expect, it } from 'vitest';

import { type ListingRow, toListingPage } from './listing-page';

const row = (overrides: Partial<ListingRow>): ListingRow => ({
  slug: 'a',
  title: 'A',
  locale: 'en',
  pinnedAt: null,
  publishedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

describe('toListingPage', () => {
  it("shows each slug once, in the reader's locale, keeping the slug's place", () => {
    const page = toListingPage(
      [
        row({ slug: 'pinned', title: 'Pinned', pinnedAt: '2026-11-02T00:00:00.000Z' }),
        row({ slug: 'new', title: 'New', locale: 'en' }),
        row({ slug: 'new', title: '新着', locale: 'ja' }),
        row({ slug: 'old', title: 'Old', locale: 'es' }),
      ],
      'ja',
      1,
      20
    );

    expect(page).toEqual({
      items: [
        { slug: 'pinned', title: 'Pinned', publishedAt: '2026-11-01T00:00:00.000Z', pinned: true },
        { slug: 'new', title: '新着', publishedAt: '2026-11-01T00:00:00.000Z', pinned: false },
        { slug: 'old', title: 'Old', publishedAt: '2026-11-01T00:00:00.000Z', pinned: false },
      ],
      page: 1,
      totalPages: 1,
    });
  });

  it('falls back to the default locale before any other', () => {
    const page = toListingPage(
      [row({ title: 'Spanish', locale: 'es' }), row({ title: 'English', locale: 'en' })],
      'ja',
      1,
      20
    );
    expect(page.items.map((item) => item.title)).toEqual(['English']);
  });

  it('serialises a Date the query handed back', () => {
    const page = toListingPage(
      [row({ publishedAt: new Date('2026-10-05T09:00:00Z') })],
      'en',
      1,
      20
    );
    expect(page.items[0].publishedAt).toBe('2026-10-05T09:00:00.000Z');
  });

  it('pages by the given size and clamps a page past the end', () => {
    const rows = [row({ slug: 's0' }), row({ slug: 's1' }), row({ slug: 's2' })];
    expect(toListingPage(rows, 'en', 1, 2).items).toHaveLength(2);
    expect(toListingPage(rows, 'en', 9, 2)).toMatchObject({
      items: [{ slug: 's2' }],
      page: 2,
      totalPages: 2,
    });
  });

  it('leaves out a slug whose version is not published', () => {
    expect(toListingPage([row({ publishedAt: null })], 'en', 1, 20).items).toEqual([]);
  });

  it('answers an empty list as one empty page, never zero pages', () => {
    expect(toListingPage([], 'en', 3, 20)).toEqual({ items: [], page: 1, totalPages: 1 });
  });
});
