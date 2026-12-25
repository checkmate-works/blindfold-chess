import { beforeEach, describe, expect, it, vi } from 'vitest';

import { publishMemberArticle } from './publishMemberArticle';
import { updateMemberArticle } from './updateMemberArticle';

// `after()` needs a request scope that a unit test does not have; collect the
// callbacks and run them by hand, as the framework does once the response is sent.
const afterCallbacks: (() => Promise<void>)[] = [];
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (callback: () => Promise<void>) => {
    afterCallbacks.push(callback);
  },
}));

const mocks = vi.hoisted(() => ({
  publishMemberArticle: vi.fn(),
  updateMemberArticle: vi.fn(),
  checkArticleTextNow: vi.fn(),
}));
vi.mock('@/lib/articles/member-article-mutations', () => ({
  publishMemberArticle: mocks.publishMemberArticle,
  updateMemberArticle: mocks.updateMemberArticle,
}));
vi.mock('@/lib/content/check-unchecked-article-texts', () => ({
  checkArticleTextNow: mocks.checkArticleTextNow,
}));

beforeEach(() => {
  afterCallbacks.length = 0;
  for (const mock of Object.values(mocks)) mock.mockReset();
});

async function runAfterResponseWork(): Promise<void> {
  for (const callback of afterCallbacks.splice(0)) await callback();
}

const DOC = { type: 'doc', content: [] };

describe('the text check after a member article is written', () => {
  it('judges a published article after the response, not before it', async () => {
    mocks.publishMemberArticle.mockResolvedValue({ success: true, slug: 'my-article' });

    expect(await publishMemberArticle('article-1')).toEqual({ success: true, slug: 'my-article' });
    expect(mocks.checkArticleTextNow).not.toHaveBeenCalled();

    await runAfterResponseWork();
    expect(mocks.checkArticleTextNow).toHaveBeenCalledExactlyOnceWith('article-1');
  });

  it('hands a saved article to the check after the response, which skips it while it is a draft', async () => {
    mocks.updateMemberArticle.mockResolvedValue({ success: true });

    expect(await updateMemberArticle('article-1', { title: 'T', contentJson: DOC })).toEqual({
      success: true,
    });
    expect(mocks.checkArticleTextNow).not.toHaveBeenCalled();

    await runAfterResponseWork();
    expect(mocks.checkArticleTextNow).toHaveBeenCalledExactlyOnceWith('article-1');
  });

  it('schedules nothing when the write was refused', async () => {
    mocks.publishMemberArticle.mockResolvedValue({ error: 'notAvailable' });
    mocks.updateMemberArticle.mockResolvedValue({ error: 'removedByModeration' });

    expect(await publishMemberArticle('article-1')).toEqual({ error: 'notAvailable' });
    expect(await updateMemberArticle('article-1', { title: 'T', contentJson: DOC })).toEqual({
      error: 'removedByModeration',
    });

    expect(afterCallbacks).toHaveLength(0);
  });
});
