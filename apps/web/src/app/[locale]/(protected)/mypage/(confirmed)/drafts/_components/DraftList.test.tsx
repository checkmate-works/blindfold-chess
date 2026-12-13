import { type ReactNode, createElement } from 'react';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DraftList, type DraftListItem, type DraftListLabels } from './DraftList';

const mockDeletePositionDraft = vi.fn();
const mockRefresh = vi.fn();

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft', () => ({
  deletePositionDraft: (...args: unknown[]) => mockDeletePositionDraft(...args),
}));

vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement('a', { href }, children),
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
}));

vi.mock('@/lib/positions/ui/ThemedBoardThumbnail', () => ({
  ThemedBoardThumbnail: ({ fen }: { fen: string }) =>
    createElement('div', { 'data-testid': 'thumbnail', 'data-fen': fen }),
}));

vi.mock('@/app/[locale]/_components/ConfirmationModal');

const LABELS: DraftListLabels = {
  empty: 'No drafts',
  kind: { puzzle: 'Puzzle', memory: 'Position memory' },
  untitled: 'Untitled',
  continue: 'Continue',
  unreadableBadge: 'Cannot be opened',
  unreadableReason: { newerVersion: 'Saved by a newer version', invalid: 'Could not be read' },
  deleteDraft: 'Delete draft',
  deleteConfirmTitle: 'Delete this draft?',
  deleteConfirmMessage: 'A deleted draft cannot be restored.',
  deleteConfirm: 'Delete',
  deleteCancel: 'Cancel',
  deleteRateLimited: 'Too many attempts',
  deleteFailed: 'Something went wrong',
};

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function draft(overrides: Partial<DraftListItem> = {}): DraftListItem {
  return {
    id: 'draft-1',
    kind: 'puzzle',
    title: 'My puzzle',
    fen: START_FEN,
    revision: 1,
    updatedAt: '2026-12-13T00:00:00.000Z',
    updatedAtLabel: 'Updated 3 hours ago',
    readable: true,
    unreadableReason: null,
    ...overrides,
  };
}

function renderList(drafts: DraftListItem[]) {
  return render(<DraftList drafts={drafts} labels={LABELS} locale="en" />);
}

describe('DraftList', () => {
  beforeEach(() => {
    mockDeletePositionDraft.mockReset();
    mockRefresh.mockReset();
  });

  it('says there are no drafts when the list is empty', () => {
    renderList([]);
    expect(screen.getByText('No drafts')).toBeInTheDocument();
    expect(screen.queryByTestId('draft-row')).not.toBeInTheDocument();
  });

  it('links a readable draft back to the creation page of its kind', () => {
    renderList([
      draft({ id: 'p1', kind: 'puzzle' }),
      draft({ id: 'm1', kind: 'memory', title: null }),
    ]);
    const links = screen.getAllByRole('link', { name: 'Continue' });
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/practice/puzzle/new?draft=p1',
      '/practice/position-memory/new?draft=m1',
    ]);
    expect(screen.getByText('Untitled')).toBeInTheDocument();
    expect(screen.getByText('Position memory')).toBeInTheDocument();
  });

  it('draws a preview only from a FEN the board can parse', () => {
    renderList([
      draft({ id: 'valid' }),
      draft({ id: 'half-typed', fen: 'rnbqkbnr/ppp' }),
      draft({ id: 'none', fen: null }),
    ]);
    const thumbnails = screen.getAllByTestId('thumbnail');
    expect(thumbnails).toHaveLength(1);
    expect(thumbnails[0]).toHaveAttribute('data-fen', START_FEN);
  });

  it('keeps an unreadable draft listed with its reason, offering delete but no continue', () => {
    renderList([
      draft({ id: 'newer', readable: false, unreadableReason: 'newerVersion' }),
      draft({ id: 'broken', readable: false, unreadableReason: 'invalid', fen: null }),
    ]);
    const rows = screen.getAllByTestId('draft-row');
    expect(rows).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Continue' })).not.toBeInTheDocument();
    expect(within(rows[0]).getByText('Cannot be opened')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Saved by a newer version')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Could not be read')).toBeInTheDocument();
    for (const row of rows) {
      expect(within(row).getByRole('button', { name: 'Delete draft' })).toBeInTheDocument();
    }
  });

  it('deletes a draft only after the confirmation, then refreshes the list', async () => {
    mockDeletePositionDraft.mockResolvedValue({ success: true });
    renderList([draft({ id: 'p1' })]);

    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    expect(mockDeletePositionDraft).not.toHaveBeenCalled();

    const dialog = screen.getByRole('dialog', { name: 'Delete this draft?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
    expect(mockDeletePositionDraft).toHaveBeenCalledWith({ id: 'p1' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not delete when the confirmation is cancelled', () => {
    renderList([draft({ id: 'p1' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockDeletePositionDraft).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('treats a draft already gone elsewhere as deleted', async () => {
    mockDeletePositionDraft.mockResolvedValue({ error: 'notFound' });
    renderList([draft({ id: 'p1' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  });

  it('keeps the dialog open without refreshing when the delete fails', async () => {
    mockDeletePositionDraft.mockResolvedValue({ error: 'rateLimited' });
    renderList([draft({ id: 'p1' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockDeletePositionDraft).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
