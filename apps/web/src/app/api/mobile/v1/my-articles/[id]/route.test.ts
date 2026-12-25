import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { POST as PUBLISH, DELETE as UNPUBLISH } from './publication/route';
import { DELETE, GET, PATCH } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/auth');

const after = vi.hoisted(() => vi.fn());
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after,
}));

const checkArticleTextNow = vi.fn();
vi.mock('@/lib/content/check-unchecked-article-texts', () => ({
  checkArticleTextNow: (...args: unknown[]) => checkArticleTextNow(...args),
}));

const getMobileOwnArticle = vi.fn();
const saveMobileOwnArticle = vi.fn();
vi.mock('@/lib/mobile-api/own-articles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/mobile-api/own-articles')>()),
  getMobileOwnArticle: (...args: unknown[]) => getMobileOwnArticle(...args),
  saveMobileOwnArticle: (...args: unknown[]) => saveMobileOwnArticle(...args),
}));

const deleteMemberArticleForUser = vi.fn();
const publishMemberArticleForUser = vi.fn();
const unpublishMemberArticleForUser = vi.fn();
vi.mock('@/lib/articles/member-article-mutations', () => ({
  deleteMemberArticleForUser: (...args: unknown[]) => deleteMemberArticleForUser(...args),
  publishMemberArticleForUser: (...args: unknown[]) => publishMemberArticleForUser(...args),
  unpublishMemberArticleForUser: (...args: unknown[]) => unpublishMemberArticleForUser(...args),
}));
vi.mock('@/lib/db', () => ({ articles: {}, articleTextPassedSql: () => null, db: {} }));

const ID = '6f1c1a52-6a0e-4a55-9d0b-0d6a8f1f1f11';
const context = { params: Promise.resolve({ id: ID }) };
const BLOCKS = [{ type: 'paragraph', inline: [{ type: 'text', text: 'Hello' }] }];
const request = (method: string, body?: unknown) =>
  new Request(`http://localhost/api/mobile/v1/my-articles/${ID}`, {
    method,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

/** Runs what the route left for after the response. */
async function runAfterWork(): Promise<void> {
  for (const [work] of after.mock.calls) await (work as () => unknown)();
}

beforeEach(() => {
  after.mockReset();
  checkArticleTextNow.mockReset();
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  userHasProfile.mockReset().mockResolvedValue(true);
  getMobileOwnArticle.mockReset().mockResolvedValue({ id: ID, blocks: BLOCKS });
  saveMobileOwnArticle.mockReset().mockResolvedValue({ success: true });
  deleteMemberArticleForUser.mockReset().mockResolvedValue({ success: true });
  publishMemberArticleForUser.mockReset().mockResolvedValue({ success: true, slug: '3f9a' });
  unpublishMemberArticleForUser.mockReset().mockResolvedValue({ success: true });
});

describe('GET /api/mobile/v1/my-articles/[id]', () => {
  it("answers the member's own article for the editor", async () => {
    const response = await GET(request('GET'), context);

    expect(await response.json()).toEqual({ id: ID, blocks: BLOCKS });
    expect(getMobileOwnArticle).toHaveBeenCalledWith('u1', ID);
  });

  it("answers 404 for an article that is not the member's", async () => {
    getMobileOwnArticle.mockResolvedValue(null);

    expect((await GET(request('GET'), context)).status).toBe(404);
  });
});

describe('PATCH /api/mobile/v1/my-articles/[id]', () => {
  it('saves the title and body, then hands the article to the text check after the response', async () => {
    const response = await PATCH(request('PATCH', { title: 'Mine', blocks: BLOCKS }), context);

    expect(await response.json()).toEqual({ success: true });
    expect(saveMobileOwnArticle).toHaveBeenCalledWith(
      'u1',
      ID,
      expect.objectContaining({ title: 'Mine', blocks: BLOCKS })
    );
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.anything(), {
      rateLimit: RATE_LIMITS.updateMemberArticle,
    });
    expect(checkArticleTextNow).not.toHaveBeenCalled();
    await runAfterWork();
    expect(checkArticleTextNow).toHaveBeenCalledWith(ID);
  });

  it('checks nothing after a refused save', async () => {
    saveMobileOwnArticle.mockResolvedValue({ error: 'removedByModeration' });
    const response = await PATCH(request('PATCH', { title: 'Mine', blocks: BLOCKS }), context);

    expect(response.status).toBe(409);
    expect(after).not.toHaveBeenCalled();
  });

  it('answers 400 for a body that is not a save request', async () => {
    const response = await PATCH(request('PATCH', { title: 'Mine' }), context);

    expect(response.status).toBe(400);
    expect(saveMobileOwnArticle).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/mobile/v1/my-articles/[id]', () => {
  it("deletes the member's own article, charged to the web's budget for deleting", async () => {
    const response = await DELETE(request('DELETE'), context);

    expect(await response.json()).toEqual({ success: true });
    expect(deleteMemberArticleForUser).toHaveBeenCalledWith('u1', ID);
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.anything(), {
      rateLimit: RATE_LIMITS.deleteMemberArticle,
    });
  });

  it("answers 404 for someone else's article, as for a missing one", async () => {
    deleteMemberArticleForUser.mockResolvedValue({ error: 'unauthorized' });
    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });
});

describe('/api/mobile/v1/my-articles/[id]/publication', () => {
  it('publishes the saved version and hands it to the text check after the response', async () => {
    const response = await PUBLISH(request('POST'), context);

    expect(await response.json()).toEqual({ slug: '3f9a' });
    expect(publishMemberArticleForUser).toHaveBeenCalledWith('u1', ID);
    await runAfterWork();
    expect(checkArticleTextNow).toHaveBeenCalledWith(ID);
  });

  it('answers 422 for an article with an empty body, and checks nothing', async () => {
    publishMemberArticleForUser.mockResolvedValue({ error: 'invalidContent' });
    const response = await PUBLISH(request('POST'), context);

    expect(response.status).toBe(422);
    expect(after).not.toHaveBeenCalled();
  });

  it('takes the article back to a draft', async () => {
    const response = await UNPUBLISH(request('DELETE'), context);

    expect(await response.json()).toEqual({ success: true });
    expect(unpublishMemberArticleForUser).toHaveBeenCalledWith('u1', ID);
  });

  it('refuses a member without a username', async () => {
    userHasProfile.mockResolvedValue(false);

    expect((await PUBLISH(request('POST'), context)).status).toBe(403);
    expect(publishMemberArticleForUser).not.toHaveBeenCalled();
  });
});
