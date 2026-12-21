import type { ReactNode } from 'react';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthorProfile } from '@/lib/users/author-profile';

vi.mock('next-intl/server', () => ({
  getTranslations:
    async ({ namespace }: { namespace: string }) =>
    (key: string) =>
      `${namespace}.${key}`,
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

vi.mock('@/i18n/routing', async () => {
  const { SUPPORTED_LOCALES } = await import('@/config');
  return { routing: { locales: SUPPORTED_LOCALES } };
});

vi.mock('../_lib/queries', () => ({
  getPublishedArticle: vi.fn(),
  getPublishedArticles: vi.fn(),
}));
vi.mock('@/lib/articles/member-article-queries', () => ({ getArticleByline: vi.fn() }));

vi.mock('@/lib/seo/jsonld', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/seo/jsonld')>()),
  JsonLd: ({ data }: { data: unknown }) => (
    <script type="application/ld+json" data-testid="jsonld">
      {JSON.stringify(data)}
    </script>
  ),
}));

vi.mock('@/app/[locale]/_components', () => ({
  PageLayout: ({ title, children }: { title: ReactNode; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock('@/app/[locale]/_components/ProseArticle', () => ({
  ProseArticle: ({ children }: { children: ReactNode }) => <article>{children}</article>,
}));
vi.mock('@/app/_components/LazyMarkdownRenderer', () => ({
  LazyMarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock('@/app/[locale]/_components/TiptapRenderer', () => ({ TiptapRenderer: () => null }));
vi.mock('@/app/[locale]/_components/CardAuthorAvatar', () => ({
  CardAuthorAvatar: (props: { displayName: string; author: { username: string } | null }) => (
    <span data-testid="author-avatar" data-username={props.author?.username ?? ''}>
      {props.displayName}
    </span>
  ),
}));

// The byline is an async Server Component, which a client render cannot
// await; the page test sees a marker and the real one is rendered below.
vi.mock('./_components/ArticleByline', () => ({
  ArticleByline: (props: { author: AuthorProfile | null }) => (
    <div data-testid="byline" data-username={props.author?.username ?? ''} />
  ),
}));
vi.mock('./_components/ArticleReportLink', () => ({
  ArticleReportLink: (props: { articleId: string; slug: string }) => (
    <a data-testid="report-link" data-article-id={props.articleId} data-slug={props.slug} />
  ),
}));

const { getPublishedArticle } = await import('../_lib/queries');
const { getArticleByline } = await import('@/lib/articles/member-article-queries');
const { default: ArticlePage } = await import('./page');
const { ArticleByline } = await vi.importActual<typeof import('./_components/ArticleByline')>(
  './_components/ArticleByline'
);

const AUTHOR_ID = '00000000-0000-4000-8000-0000000000aa';

const baseArticle = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'my-first-game',
  title: 'My first blindfold game',
  excerpt: null,
  description: null,
  content: 'Body text',
  contentJson: null,
  contentFormat: 'markdown',
  locale: 'ja',
  status: 'published',
  categoryId: null,
  displayOrder: 0,
  icon: null,
  pinnedAt: null,
  publishedAt: new Date('2026-12-01T00:00:00Z'),
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  authorId: null as string | null,
  origin: 'editorial' as 'editorial' | 'member',
};

const alice: AuthorProfile = { username: 'alice', displayName: 'Alice', avatarUrl: null };

async function renderPage(article: typeof baseArticle, locale: 'en' | 'ja' = 'en') {
  vi.mocked(getPublishedArticle).mockResolvedValue({
    article,
    availableLocales: [article.locale],
  } as never);
  const element = await ArticlePage({
    params: Promise.resolve({ locale, slug: article.slug }),
  });
  return render(element);
}

const jsonLd = () => JSON.parse(screen.getByTestId('jsonld').textContent ?? '{}');

beforeEach(() => {
  vi.mocked(getArticleByline).mockReset().mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
});

describe('ArticlePage — member article', () => {
  const memberArticle = { ...baseArticle, origin: 'member' as const, authorId: AUTHOR_ID };

  it('shows the author byline and a report link', async () => {
    vi.mocked(getArticleByline).mockResolvedValue(alice);

    await renderPage(memberArticle);

    expect(getArticleByline).toHaveBeenCalledWith(AUTHOR_ID);
    expect(screen.getByTestId('byline').dataset.username).toBe('alice');
    const report = screen.getByTestId('report-link');
    expect(report.dataset.articleId).toBe(memberArticle.id);
    expect(report.dataset.slug).toBe(memberArticle.slug);
  });

  it('does not show the not-translated notice in a locale other than the one it was written in', async () => {
    await renderPage(memberArticle, 'en');

    expect(screen.queryByText('articles.notTranslatedNotice')).toBeNull();
  });

  it('credits the member as the JSON-LD author, linking their profile', async () => {
    vi.mocked(getArticleByline).mockResolvedValue(alice);

    await renderPage(memberArticle, 'en');

    expect(jsonLd().author).toEqual({
      '@type': 'Person',
      name: 'Alice',
      url: expect.stringMatching(/\/en\/u\/alice$/),
    });
  });

  it('credits an anonymous Person without a url when the author is gone', async () => {
    await renderPage(memberArticle);

    expect(jsonLd().author).toEqual({ '@type': 'Person', name: 'Common.anonymousUser' });
  });
});

describe('ArticlePage — editorial article', () => {
  it('shows neither a byline nor a report link and keeps the organization as author', async () => {
    await renderPage(baseArticle);

    expect(screen.queryByTestId('byline')).toBeNull();
    expect(screen.queryByTestId('report-link')).toBeNull();
    expect(getArticleByline).not.toHaveBeenCalled();
    expect(jsonLd().author['@type']).toBe('Organization');
  });

  it('still shows the not-translated notice under locale fallback', async () => {
    await renderPage(baseArticle, 'en');

    expect(screen.getByText('articles.notTranslatedNotice')).toBeTruthy();
  });
});

describe('ArticleByline', () => {
  it('shows the "written by" label and the author name', async () => {
    render(await ArticleByline({ author: alice, locale: 'en' }));

    expect(screen.getByText('articles.writtenBy')).toBeTruthy();
    expect(screen.getByTestId('author-avatar').textContent).toBe('Alice');
    expect(screen.getByTestId('author-avatar').dataset.username).toBe('alice');
  });

  it('shows the anonymous user, unlinked, when there is no author to show', async () => {
    render(await ArticleByline({ author: null, locale: 'en' }));

    expect(screen.getByTestId('author-avatar').textContent).toBe('Common.anonymousUser');
    expect(screen.getByTestId('author-avatar').dataset.username).toBe('');
  });
});
