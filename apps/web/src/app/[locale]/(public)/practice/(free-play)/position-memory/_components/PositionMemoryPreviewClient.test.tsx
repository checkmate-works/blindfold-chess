import type { ReactNode } from 'react';

import {
  readPendingPositionDraft,
  writePendingPositionDraft,
} from '@blindfold-chess/features/position-draft';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';
import type { ThemeOption } from '@/lib/themes/types';

import { publishPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/publishPositionDraft';

import { createPosition } from '../_actions/createPosition';
import { DRAFT_STORAGE_KEY, type PositionMemoryDraftV1 } from '../_lib/draft-storage';
import { PositionMemoryPreviewClient } from './PositionMemoryPreviewClient';

const { mockPush, mockReplace } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
}));
vi.mock('@/i18n/routing', () => {
  const router = { push: mockPush, replace: mockReplace };
  return {
    useRouter: () => router,
    Link: ({ href, children }: { href: string; children: ReactNode }) => (
      <a href={href}>{children}</a>
    ),
  };
});

vi.mock('@/i18n/use-safe-translations');
vi.mock('next-navigation-guard');
vi.mock('@/app/_components');
vi.mock('@/app/[locale]/_components', () => ({
  SectionTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));
vi.mock('@/app/[locale]/_components/ConfirmationModal');
vi.mock('@/app/[locale]/_components/Modal', () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));
vi.mock('./single-position/PositionDetailBoard', () => ({
  PositionDetailBoard: ({ fen }: { fen: string }) => <div data-testid="board" data-fen={fen} />,
}));

vi.mock('../_actions/createPosition', () => ({ createPosition: vi.fn() }));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/publishPositionDraft', () => ({
  publishPositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft', () => ({
  deletePositionDraft: vi.fn(),
}));

const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const DRAFT_ID = '22222222-2222-4222-8222-222222222222';
const PREVIEW_PATH = '/practice/position-memory/new/preview';

function writeSlot(overrides: Partial<PositionMemoryDraftV1> = {}) {
  const slot: PositionMemoryDraftV1 = {
    version: 1,
    fen: VALID_FEN,
    title: 'Slot title',
    description: '',
    activeTab: 'board',
    flipped: false,
    ...overrides,
  };
  sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(slot));
}

function openPreview(search = '') {
  window.history.replaceState({}, '', `${PREVIEW_PATH}${search}`);
}

const THEMES = [{ id: 'live-theme', label: 'Pin' }] as unknown as ThemeOption[];

function renderPreview() {
  return render(<PositionMemoryPreviewClient availableThemes={THEMES} availableChunks={[]} />);
}

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  vi.mocked(createPosition).mockReset();
  vi.mocked(publishPositionDraft).mockReset();
  sessionStorage.clear();
  localStorage.clear();
  openPreview();
});

describe('PositionMemoryPreviewClient', () => {
  describe('a slot attached to a server draft', () => {
    it('publishes through the draft, not by creating from the slot', async () => {
      vi.mocked(publishPositionDraft).mockResolvedValue({
        success: true,
        id: 'new-position',
        grantedRanks: [],
      } as never);
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      await writePendingPositionDraft(localStorageAdapter, {
        v: 1,
        kind: 'memory',
        draftId: DRAFT_ID,
        baseRevision: 5,
        payload: {
          version: 1,
          fen: VALID_FEN,
          title: 'Slot title',
          description: '',
          themeIds: [],
          chunkIds: [],
          forkedFromId: null,
          solution: [],
        },
        savedAt: '2026-12-13T00:00:00.000Z',
      });
      openPreview(`?draft=${DRAFT_ID}`);
      renderPreview();

      await act(async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'createCta' }));
      });

      expect(publishPositionDraft).toHaveBeenCalledWith({
        id: DRAFT_ID,
        kind: 'memory',
        baseRevision: 5,
      });
      expect(createPosition).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          '/practice/position-memory/new-position?toast=position_created'
        )
      );
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
      expect(await readPendingPositionDraft(localStorageAdapter, 'memory', DRAFT_ID)).toBeNull();
    });

    it('asks the author to go back when the draft was saved elsewhere since', async () => {
      vi.mocked(publishPositionDraft).mockResolvedValue({
        error: 'draftConflict',
        currentRevision: 6,
        currentUpdatedAt: '2026-12-13T00:00:00.000Z',
      });
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openPreview(`?draft=${DRAFT_ID}`);
      renderPreview();

      await act(async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'createCta' }));
      });

      expect(await screen.findByText('conflictTitle')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
    });

    it('shows a draft-specific message for a draft that is gone', async () => {
      vi.mocked(publishPositionDraft).mockResolvedValue({ error: 'notFound' });
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openPreview(`?draft=${DRAFT_ID}`);
      renderPreview();

      await act(async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'createCta' }));
      });

      expect(await screen.findByText('errors.notFound')).toBeInTheDocument();
    });

    it('goes back to edit with the same ?draft=', async () => {
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openPreview(`?draft=${DRAFT_ID}`);
      renderPreview();

      fireEvent.click(await screen.findByRole('button', { name: 'backToEditCta' }));

      expect(mockPush).toHaveBeenCalledWith(`/practice/position-memory/new?draft=${DRAFT_ID}`);
    });
  });

  describe('a slot that does not match the URL', () => {
    it('sends a slot that names a draft back to the plain first step when the URL has no ?draft=', async () => {
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      renderPreview();

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith('/practice/position-memory/new')
      );
      expect(screen.queryByRole('button', { name: 'createCta' })).not.toBeInTheDocument();
    });

    it('sends the author to the draft the URL names when the slot does not belong to it', async () => {
      writeSlot();
      openPreview(`?draft=${DRAFT_ID}`);
      renderPreview();

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith(`/practice/position-memory/new?draft=${DRAFT_ID}`)
      );
    });
  });

  describe('an unattached slot', () => {
    it('creates from the slot, sending only the tags the catalog still has, and says what was left out', async () => {
      vi.mocked(createPosition).mockResolvedValue({
        success: true,
        id: 'new-position',
        grantedRanks: [],
      } as never);
      writeSlot({ themeIds: ['live-theme', 'deleted-theme'], chunkIds: [] });
      renderPreview();

      expect(await screen.findByText('droppedTags')).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'createCta' }));
      });

      expect(createPosition).toHaveBeenCalledWith(
        expect.objectContaining({ themeIds: ['live-theme'], chunkIds: [] })
      );
      expect(publishPositionDraft).not.toHaveBeenCalled();
    });

    it('goes back to edit without ?draft=', async () => {
      writeSlot();
      renderPreview();

      fireEvent.click(await screen.findByRole('button', { name: 'backToEditCta' }));

      expect(mockPush).toHaveBeenCalledWith('/practice/position-memory/new');
    });
  });
});
