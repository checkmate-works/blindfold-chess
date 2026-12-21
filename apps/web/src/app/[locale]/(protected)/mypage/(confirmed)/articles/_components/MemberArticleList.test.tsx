import { type ReactNode, createElement } from 'react';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MemberArticleList, type MemberArticleListItem } from './MemberArticleList';

const mockDelete = vi.fn();
const mockRefresh = vi.fn();

vi.mock('../_actions/deleteMemberArticle', () => ({
  deleteMemberArticle: (...args: unknown[]) => mockDelete(...args),
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement('a', { href }, children),
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement('a', { href }, children),
}));

// The shared stub without the portal and animation, plus the error line the
// delete dialog uses to say why a delete was refused.
vi.mock('@/app/[locale]/_components/ConfirmationModal', () => ({
  ConfirmationModal: ({
    isOpen,
    title,
    confirmText,
    error,
    onConfirm,
  }: {
    isOpen: boolean;
    title: string;
    confirmText: string;
    error?: string | null;
    onConfirm: () => void;
  }) =>
    isOpen
      ? createElement(
          'div',
          { role: 'dialog', 'aria-label': title },
          createElement('button', { type: 'button', onClick: onConfirm }, confirmText),
          error ? createElement('p', null, error) : null
        )
      : null,
}));

const MESSAGES: Record<string, string> = {
  'memberArticles.empty': 'No articles yet',
  'memberArticles.edit': 'Edit',
  'memberArticles.view': 'View',
  'memberArticles.delete': 'Delete',
  'memberArticles.cancel': 'Cancel',
  'memberArticles.deleteConfirmTitle': 'Delete this article?',
  'memberArticles.deleteConfirmMessage': 'Deleted permanently.',
  'memberArticles.statusDraft': 'Draft',
  'memberArticles.statusPublished': 'Published',
  'memberArticles.statusRemoved': 'Removed by moderators',
  'memberArticles.errors.rateLimited': 'Too many requests.',
  'memberArticles.errors.generic': 'Something went wrong.',
};

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: (namespace: string) => {
    const t = (key: string) => MESSAGES[`${namespace}.${key}`] ?? `${namespace}.${key}`;
    t.has = (key: string) => `${namespace}.${key}` in MESSAGES;
    return t;
  },
}));

function article(overrides: Partial<MemberArticleListItem> = {}): MemberArticleListItem {
  return {
    id: 'a1',
    title: 'My article',
    status: 'draft',
    updatedAt: '2026-12-20T00:00:00.000Z',
    updatedAtLabel: 'Dec 20, 2026',
    viewHref: null,
    ...overrides,
  };
}

function row(id: string) {
  const element = screen
    .getAllByTestId('member-article-row')
    .find((li) => li.getAttribute('data-article-id') === id);
  if (!element) throw new Error(`no row ${id}`);
  return within(element);
}

describe('MemberArticleList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('says there are no articles when the list is empty', () => {
    render(<MemberArticleList articles={[]} locale="en" />);
    expect(screen.getByText('No articles yet')).toBeInTheDocument();
  });

  it('offers edit and delete for a draft, but nothing to view', () => {
    render(<MemberArticleList articles={[article()]} locale="en" />);
    const draft = row('a1');
    expect(draft.getByText('Draft')).toBeInTheDocument();
    expect(draft.getByText('Dec 20, 2026')).toBeInTheDocument();
    expect(draft.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/mypage/articles/a1/edit'
    );
    expect(draft.queryByRole('link', { name: 'View' })).not.toBeInTheDocument();
    expect(draft.getByRole('button', { name: 'Delete: My article' })).toBeInTheDocument();
  });

  it('links a published article to its public page', () => {
    render(
      <MemberArticleList
        articles={[article({ status: 'published', viewHref: '/ja/articles/my-article' })]}
        locale="en"
      />
    );
    const published = row('a1');
    expect(published.getByText('Published')).toBeInTheDocument();
    expect(published.getByRole('link', { name: 'View' })).toHaveAttribute(
      'href',
      '/ja/articles/my-article'
    );
  });

  it('lets a removed article only be deleted', () => {
    render(<MemberArticleList articles={[article({ status: 'removed' })]} locale="en" />);
    const removed = row('a1');
    expect(removed.getByText('Removed by moderators')).toBeInTheDocument();
    expect(removed.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
    expect(removed.queryByRole('link', { name: 'View' })).not.toBeInTheDocument();
    expect(removed.getByRole('button', { name: 'Delete: My article' })).toBeInTheDocument();
  });

  it('deletes after confirmation and refreshes the list', async () => {
    mockDelete.mockResolvedValue({ success: true });
    render(<MemberArticleList articles={[article()]} locale="en" />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete: My article' }));
    expect(mockDelete).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockDelete).toHaveBeenCalledWith('a1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open with the reason when the delete is refused', async () => {
    mockDelete.mockResolvedValue({ error: 'rateLimited' });
    render(<MemberArticleList articles={[article()]} locale="en" />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete: My article' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Too many requests.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
