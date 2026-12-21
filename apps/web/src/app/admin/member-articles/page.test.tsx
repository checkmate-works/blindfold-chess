import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import type { MemberArticleListRow } from './_lib/queries';
import AdminMemberArticlesPage from './page';

const mockGetMemberArticleListPage = vi.fn();

vi.mock('@/app/admin/_lib/auth', () => ({ requireAdminPage: vi.fn() }));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

vi.mock('@/lib/page-search-params', () => ({
  pageSearchParamsCache: { parse: async () => ({ page: 1 }) },
}));

vi.mock('./_lib/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/queries')>()),
  getMemberArticleListPage: (...args: unknown[]) => mockGetMemberArticleListPage(...args),
}));

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {},
}));

vi.mock('./_components/RemoveMemberArticleButton', () => ({
  RemoveMemberArticleButton: ({ articleId }: { articleId: string }) => (
    <button type="button">remove {articleId}</button>
  ),
}));

vi.mock('@/app/[locale]/_components', () => ({
  PaginationNavView: () => null,
}));

function row(overrides: Partial<MemberArticleListRow>): MemberArticleListRow {
  return {
    id: 'a1',
    title: 'Title',
    slug: 'slug',
    status: 'published',
    publishedAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-02T00:00:00Z'),
    authorId: 'user-1',
    authorUsername: 'alice',
    ...overrides,
  };
}

async function renderWith(rows: MemberArticleListRow[]) {
  mockGetMemberArticleListPage.mockResolvedValue({
    rows,
    totalCount: rows.length,
    currentPage: 1,
    totalPages: 1,
    pageSize: 20,
  });
  render(await AdminMemberArticlesPage({ searchParams: Promise.resolve({}) }));
}

function rowOf(title: string): HTMLElement {
  const tr = screen.getByText(title).closest('tr');
  if (!tr) throw new Error(`no row for ${title}`);
  return tr;
}

describe('AdminMemberArticlesPage', () => {
  beforeEach(() => {
    mockGetMemberArticleListPage.mockReset();
  });

  it('links a published article to its public page and offers to take it down', async () => {
    await renderWith([row({ id: 'pub', title: 'Published one', slug: 'published-one' })]);

    const tr = rowOf('Published one');
    expect(within(tr).getByRole('link', { name: /memberArticles.viewPublic/ })).toHaveAttribute(
      'href',
      '/en/articles/published-one'
    );
    expect(within(tr).getByRole('button', { name: 'remove pub' })).toBeInTheDocument();
    expect(within(tr).getByRole('link', { name: 'alice' })).toHaveAttribute(
      'href',
      '/admin/users/user-1'
    );
  });

  it('gives a draft no public link but still lets it be taken down', async () => {
    await renderWith([row({ id: 'dr', title: 'Draft one', status: 'draft', publishedAt: null })]);

    const tr = rowOf('Draft one');
    expect(within(tr).queryByRole('link', { name: /viewPublic/ })).not.toBeInTheDocument();
    expect(within(tr).getByRole('button', { name: 'remove dr' })).toBeInTheDocument();
  });

  it('lists a removed article without a public link or a take-down button', async () => {
    await renderWith([row({ id: 'rm', title: 'Removed one', status: 'removed' })]);

    const tr = rowOf('Removed one');
    expect(within(tr).getByText('memberArticles.statuses.removed')).toBeInTheDocument();
    expect(within(tr).queryByRole('link', { name: /viewPublic/ })).not.toBeInTheDocument();
    expect(within(tr).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the deleted-user label for an article whose author was purged', async () => {
    await renderWith([row({ title: 'Orphan', authorId: null, authorUsername: null })]);

    expect(within(rowOf('Orphan')).getByText('deletedUser')).toBeInTheDocument();
  });
});
