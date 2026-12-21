import type { ReactNode } from 'react';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MemberArticleListItem } from '@/lib/articles/member-article-queries';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('@/lib/articles/member-article-queries', () => ({
  listPublishedMemberArticlesByAuthor: vi.fn(),
}));

vi.mock('../_lib/load-archive-context', () => ({
  loadProfileArchiveContext: vi.fn(),
}));

vi.mock('../_lib/archive-metadata', () => ({
  buildProfileArchiveMetadata: vi.fn(async () => ({})),
}));

vi.mock('../_components/ProfileShell', () => ({
  ProfileShell: ({ activeTab, children }: { activeTab: string; children: ReactNode }) => (
    <main data-testid="profile-shell" data-active-tab={activeTab}>
      {children}
    </main>
  ),
}));

vi.mock('@/app/[locale]/_components/PaginationNav', () => ({
  PaginationNav: (props: {
    currentPage: number;
    totalPages: number;
    buildHref: (page: number) => string;
  }) => (
    <nav
      data-testid="pagination"
      data-current={props.currentPage}
      data-total={props.totalPages}
      data-page2={props.buildHref(2)}
    />
  ),
}));

const { listPublishedMemberArticlesByAuthor } =
  await import('@/lib/articles/member-article-queries');
const { loadProfileArchiveContext } = await import('../_lib/load-archive-context');
const { buildProfileArchiveMetadata } = await import('../_lib/archive-metadata');
const { default: ProfileArticlesPage, generateMetadata } = await import('./page');

const PROFILE_ID = '00000000-0000-4000-8000-0000000000aa';

function contextWithCount(articlesCount: number) {
  return {
    profile: { id: PROFILE_ID, username: 'alice' },
    currentUserId: undefined,
    isOwnProfile: false,
    shell: { articlesCount },
  } as never;
}

function article(n: number): MemberArticleListItem {
  return {
    id: `article-${n}`,
    slug: `slug-${n}`,
    title: `Title ${n}`,
    excerpt: n === 1 ? null : `Excerpt ${n}`,
    publishedAt: new Date('2026-12-01T12:00:00Z'),
  };
}

async function renderPage(query: Record<string, string> = {}) {
  const element = await ProfileArticlesPage({
    params: Promise.resolve({ locale: 'en', username: 'alice' }),
    searchParams: Promise.resolve(query),
  });
  return render(element);
}

beforeEach(() => {
  vi.mocked(listPublishedMemberArticlesByAuthor).mockReset().mockResolvedValue([]);
  vi.mocked(loadProfileArchiveContext).mockReset().mockResolvedValue(contextWithCount(0));
});

afterEach(cleanup);

describe('ProfileArticlesPage', () => {
  it('lists the member published articles as cards linking to the shared article page', async () => {
    vi.mocked(loadProfileArchiveContext).mockResolvedValue(contextWithCount(2));
    vi.mocked(listPublishedMemberArticlesByAuthor).mockResolvedValue([article(1), article(2)]);

    await renderPage();

    expect(screen.getByTestId('profile-shell').dataset.activeTab).toBe('articles');
    expect(screen.getByRole('link', { name: /Title 1/ }).getAttribute('href')).toBe(
      '/articles/slug-1'
    );
    expect(screen.getByRole('link', { name: /Title 2/ }).getAttribute('href')).toBe(
      '/articles/slug-2'
    );
    expect(screen.getByText('Excerpt 2')).toBeTruthy();
    expect(screen.getAllByText('Dec 1, 2026')).toHaveLength(2);
    expect(screen.queryByText('noArticles')).toBeNull();
  });

  it('shows the empty message and skips the list query when the member has no published article', async () => {
    await renderPage();

    expect(screen.getByText('noArticles')).toBeTruthy();
    expect(listPublishedMemberArticlesByAuthor).not.toHaveBeenCalled();
    expect(screen.getByTestId('pagination').dataset.total).toBe('0');
  });

  it('reads the requested page by offset and links further pages under the profile', async () => {
    vi.mocked(loadProfileArchiveContext).mockResolvedValue(contextWithCount(25));
    vi.mocked(listPublishedMemberArticlesByAuthor).mockResolvedValue([article(21)]);

    await renderPage({ page: '3' });

    expect(listPublishedMemberArticlesByAuthor).toHaveBeenCalledWith(PROFILE_ID, 10, 20);
    const nav = screen.getByTestId('pagination');
    expect(nav.dataset.current).toBe('3');
    expect(nav.dataset.total).toBe('3');
    expect(nav.dataset.page2).toBe('/en/u/alice/articles?page=2');
  });

  it('clamps a page past the end to the last page', async () => {
    vi.mocked(loadProfileArchiveContext).mockResolvedValue(contextWithCount(25));

    await renderPage({ page: '99' });

    expect(listPublishedMemberArticlesByAuthor).toHaveBeenCalledWith(PROFILE_ID, 10, 20);
  });

  it('builds the metadata from the articles tab label and segment', async () => {
    await generateMetadata({
      params: Promise.resolve({ locale: 'en', username: 'alice' }),
      searchParams: Promise.resolve({}),
    });

    expect(buildProfileArchiveMetadata).toHaveBeenCalledWith({
      locale: 'en',
      username: 'alice',
      labelKey: 'articlesTab',
      segment: 'articles',
    });
  });
});
