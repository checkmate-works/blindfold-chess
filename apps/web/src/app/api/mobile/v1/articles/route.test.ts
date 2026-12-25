import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from './route';

const listMobileArticles = vi.fn();
vi.mock('@/lib/mobile-api/articles', () => ({
  listMobileArticles: (...args: unknown[]) => listMobileArticles(...args),
  mobileArticleLocale: (value: string | null) => value ?? 'en',
}));
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));

const PAGE = { items: [], page: 1, totalPages: 1 };

describe('GET /api/mobile/v1/articles', () => {
  beforeEach(() => {
    listMobileArticles.mockReset().mockResolvedValue(PAGE);
  });

  it('answers the asked-for page without a token', async () => {
    const response = await GET(
      new Request('http://localhost/api/mobile/v1/articles?page=2&locale=ja')
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(listMobileArticles).toHaveBeenCalledWith('ja', 2);
  });

  it('answers 503 for the app to retry when the read fails', async () => {
    listMobileArticles.mockRejectedValue(new Error('db down'));

    const response = await GET(new Request('http://localhost/api/mobile/v1/articles'));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'temporarilyUnavailable' });
  });
});
