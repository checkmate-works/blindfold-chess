import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from './route';

const getMobileArticle = vi.fn();
vi.mock('@/lib/mobile-api/articles', () => ({
  getMobileArticle: (...args: unknown[]) => getMobileArticle(...args),
  mobileArticleLocale: (value: string | null) => value ?? 'en',
}));

const ARTICLE = {
  slug: 'openings',
  title: 'Openings',
  publishedAt: '2026-11-01T00:00:00.000Z',
  pinned: false,
  locale: 'ja',
  body: { format: 'markdown', source: 'Body' },
};

const get = (query = '') =>
  GET(new Request(`http://localhost/api/mobile/v1/articles/openings${query}`), {
    params: Promise.resolve({ slug: 'openings' }),
  });

describe('GET /api/mobile/v1/articles/[slug]', () => {
  beforeEach(() => {
    getMobileArticle.mockReset().mockResolvedValue(ARTICLE);
  });

  it("answers the editorial article in the app's language without a token", async () => {
    const response = await get('?locale=ja');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(ARTICLE);
    expect(getMobileArticle).toHaveBeenCalledWith('openings', 'ja');
  });

  it("answers 403 memberArticle, and nothing else, for a member article's slug", async () => {
    getMobileArticle.mockResolvedValue('memberArticle');
    const response = await get();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'memberArticle' });
  });

  it('answers 404 for a slug that names nothing published', async () => {
    getMobileArticle.mockResolvedValue(null);
    const response = await get();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });
});
