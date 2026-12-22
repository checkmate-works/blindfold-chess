import type { ComponentProps, ReactNode } from 'react';

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CommentThreadSection } from './CommentThreadSection';

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock('./JoinConversationToggle', () => ({
  JoinConversationToggle: ({ children }: { children: ReactNode }) => (
    <div data-testid="toggle">{children}</div>
  ),
}));
vi.mock('./CommentTreeLoadMore', () => ({
  CommentTreeLoadMore: ({ resetKey, children }: { resetKey: string; children: ReactNode }) => (
    <div data-testid="load-more" data-reset-key={resetKey}>
      {children}
    </div>
  ),
}));
vi.mock('./CommentTreeBatch', () => ({
  CommentTreeBatch: ({ sortBy }: { sortBy: string }) => <div data-testid="batch">{sortBy}</div>,
}));

type Props = ComponentProps<typeof CommentThreadSection>;

const COMMENTS = [{ id: 'c1' }] as unknown as Props['comments'];

async function renderSection(overrides: Partial<Props>) {
  render(
    await CommentThreadSection({
      locale: 'en',
      currentUserId: 'u1',
      commentCount: 1,
      comments: COMMENTS,
      hasMoreComments: false,
      attachments: new Map(),
      sortBy: 'popular',
      resetKey: 'popular',
      loadMoreAction: vi.fn(),
      thread: {} as Props['thread'],
      newPostForm: <form data-testid="form" />,
      sortControl: <div data-testid="sort" />,
      ...overrides,
    })
  );
}

describe('CommentThreadSection', () => {
  it('stands the composer open for a signed-in reader of an empty thread', async () => {
    await renderSection({ commentCount: 0, comments: [] });

    expect(screen.getByTestId('form')).toBeInTheDocument();
    expect(screen.queryByTestId('toggle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sort')).not.toBeInTheDocument();
    expect(screen.queryByTestId('load-more')).not.toBeInTheDocument();
  });

  it.each([
    ['a signed-out reader of an empty thread', { currentUserId: undefined, commentCount: 0 }],
    ['a signed-in reader of a thread with comments', {}],
  ])('puts the composer behind the join button for %s', async (_, overrides) => {
    await renderSection(overrides);

    expect(screen.getByTestId('toggle')).toContainElement(screen.getByTestId('form'));
  });

  it('draws the sort control above the first batch, under the reset key it was given', async () => {
    await renderSection({ resetKey: 'thread-1' });

    const loadMore = screen.getByTestId('load-more');
    expect(loadMore).toHaveAttribute('data-reset-key', 'thread-1');
    expect(loadMore).toContainElement(screen.getByText('popular'));
    expect(
      screen.getByTestId('sort').compareDocumentPosition(loadMore) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('draws the comments without a sort control when the thread has none', async () => {
    await renderSection({ sortControl: undefined });

    expect(screen.queryByTestId('sort')).not.toBeInTheDocument();
    expect(screen.getByTestId('batch')).toBeInTheDocument();
  });
});
