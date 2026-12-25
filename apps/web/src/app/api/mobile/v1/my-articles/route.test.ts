import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { mobileError } from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { GET, POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/auth');

const listMobileOwnArticles = vi.fn();
const createMobileOwnArticle = vi.fn();
vi.mock('@/lib/mobile-api/own-articles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mobile-api/own-articles')>()),
  listMobileOwnArticles: (...args: unknown[]) => listMobileOwnArticles(...args),
  createMobileOwnArticle: (...args: unknown[]) => createMobileOwnArticle(...args),
}));
vi.mock('@/lib/articles/member-article-mutations', () => ({}));
vi.mock('@/lib/db', () => ({ articles: {}, articleTextPassedSql: () => null, db: {} }));

const URL = 'http://localhost/api/mobile/v1/my-articles';
const BLOCKS = [{ type: 'paragraph', inline: [{ type: 'text', text: 'Hello' }] }];

const post = (body: unknown) =>
  POST(new Request(URL, { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  userHasProfile.mockReset().mockResolvedValue(true);
  listMobileOwnArticles.mockReset().mockResolvedValue({ canWrite: true, articles: [] });
  createMobileOwnArticle.mockReset().mockResolvedValue({ success: true, id: 'a1' });
});

describe('GET /api/mobile/v1/my-articles', () => {
  it("answers the member's own articles", async () => {
    const response = await GET(new Request(URL));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ canWrite: true, articles: [] });
    expect(listMobileOwnArticles).toHaveBeenCalledWith('u1');
  });

  it('refuses a member without a username', async () => {
    userHasProfile.mockResolvedValue(false);

    expect((await GET(new Request(URL))).status).toBe(403);
    expect(listMobileOwnArticles).not.toHaveBeenCalled();
  });
});

describe('POST /api/mobile/v1/my-articles', () => {
  it("starts a draft in the article's language, charged to the web's budget for new articles", async () => {
    const response = await post({ title: 'Mine', blocks: BLOCKS, locale: 'ja' });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 'a1' });
    expect(createMobileOwnArticle).toHaveBeenCalledWith('u1', {
      title: 'Mine',
      blocks: BLOCKS,
      locale: 'ja',
    });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.anything(), {
      rateLimit: RATE_LIMITS.createMemberArticle,
    });
  });

  it('writes in English when the language sent is not one of the site', async () => {
    await post({ title: 'Mine', blocks: BLOCKS, locale: 'xx' });

    expect(createMobileOwnArticle).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ locale: 'en' })
    );
  });

  it.each([
    ['no title', { blocks: BLOCKS }],
    ['blocks that are not a list', { title: 'Mine', blocks: 'text' }],
    ['a body that is not an object', 'text'],
  ])('answers 400 for %s', async (_label, body) => {
    const response = await post(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalidInput' });
    expect(createMobileOwnArticle).not.toHaveBeenCalled();
  });

  it.each([
    ['invalidTitle', 422, 'invalidTitle'],
    ['invalidContent', 422, 'invalidContent'],
    ['notAvailable', 403, 'notAvailable'],
    ['moderation.termsAcceptanceRequired', 403, 'termsAcceptanceRequired'],
    ['removedByModeration', 409, 'removedByModeration'],
    ['unauthorized', 404, 'notFound'],
    ['notFound', 404, 'notFound'],
  ])('answers a write refused as %s with %i', async (error, status, code) => {
    createMobileOwnArticle.mockResolvedValue({ error });
    const response = await post({ title: 'Mine', blocks: BLOCKS });

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: code });
  });

  it('refuses a suspended member before reading the request as a write', async () => {
    authorizeMobileRequest.mockResolvedValue({ ok: false, response: mobileError('banned', 403) });

    expect((await post({ title: 'Mine', blocks: BLOCKS })).status).toBe(403);
    expect(createMobileOwnArticle).not.toHaveBeenCalled();
  });
});
