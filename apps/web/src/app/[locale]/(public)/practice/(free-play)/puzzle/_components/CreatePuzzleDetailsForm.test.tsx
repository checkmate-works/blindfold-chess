import type { ReactNode } from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import { createPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft';
import { deletePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft';
import { publishPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/publishPositionDraft';
import { forgetServerCopies } from '@/app/[locale]/(public)/practice/(free-play)/_lib/leaving-saves';
import { takeGrantedRanks } from '@/app/[locale]/(public)/practice/_lib/granted-ranks-stash';

import { makePuzzleDraft } from '../__test-support__/puzzle-drafts';
import { DRAFT_STORAGE_KEY } from '../_lib/draft-storage';
import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import { CreatePuzzleDetailsForm } from './CreatePuzzleDetailsForm';
import { mockPush, mockReplace } from './__test-support__/stable-router';

vi.mock('@/i18n/routing', async () => {
  const { stableRouter } = await import('./__test-support__/stable-router');
  return {
    useRouter: () => stableRouter,
    Link: ({ href, children }: { href: string; children: ReactNode }) => (
      <a href={href}>{children}</a>
    ),
  };
});

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: () => (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

// createPuzzle server action — default is success; individual tests override.
// Use `vi.hoisted` so the spy exists in scope when the mock factory runs
// (vi.mock is hoisted above top-level `const`).
const { mockCreatePuzzle } = vi.hoisted(() => ({ mockCreatePuzzle: vi.fn() }));
vi.mock('../_actions/createPuzzle', () => ({
  createPuzzle: mockCreatePuzzle,
}));

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/publishPositionDraft', () => ({
  publishPositionDraft: vi.fn(),
}));

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft', () => ({
  createPositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft', () => ({
  savePositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft', () => ({
  deletePositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/_components/ConfirmationModal');
vi.mock('@/app/[locale]/_components/Modal', () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));

// PuzzleSolutionReplay is integration-tested via its own suite — stub to keep
// this file focused on the step's hand-off contract.
vi.mock('./PuzzleSolutionReplay', () => ({
  PuzzleSolutionReplay: ({
    fen,
    solutionMoves,
  }: {
    fen: string;
    solutionMoves: Array<{ san: string; note: string | null }>;
  }) => (
    <div
      data-testid="solution-replay"
      data-fen={fen}
      data-move-count={solutionMoves.length}
      data-sans={solutionMoves.map((m) => m.san).join(' ')}
    />
  ),
}));

// next-navigation-guard is inert here — CreatePuzzleDetailsForm's dirty-state
// logic is exercised via the `submitted` flag, which we verify by asserting
// push() is called (no dialog interception).
vi.mock('next-navigation-guard');

// Stub the barrel's two consumed exports directly. Importing the real barrel
// pulls in server-only via downstream ChessBoard / modal chain, which fails
// in the jsdom test environment.
vi.mock('@/app/_components');

// SectionTitle comes from a per-locale barrel that may also touch server-only
// via sibling exports. Stub the single symbol we consume.
vi.mock('@/app/[locale]/_components');

const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function makeDraft(overrides: Partial<PuzzleDraftV1> = {}): PuzzleDraftV1 {
  return makePuzzleDraft({
    title: 'Preview Title',
    description: 'Preview description',
    moves: ['Nf3', 'Nc6'],
    notes: ['develop', ''],
    ...overrides,
  });
}

function seedDraft(overrides: Partial<PuzzleDraftV1> = {}) {
  sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft(overrides)));
}

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockCreatePuzzle.mockReset();
  vi.mocked(publishPositionDraft).mockReset();
  forgetServerCopies();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/practice/puzzle/new/details');
});

const DRAFT_ID = '22222222-2222-4222-8222-222222222222';

/** Press a button once it is live: a saved draft's step settles its link first. */
async function press(name: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  await act(async () => {
    fireEvent.click(button);
  });
}

describe('CreatePuzzleDetailsForm', () => {
  describe('hydration', () => {
    it('renders title, description, move-count metadata and the solution replay from a valid draft', () => {
      seedDraft({
        title: 'Knight fork',
        description: 'Win the queen',
        moves: ['Nf3', 'Nc6', 'Bc4'],
        notes: ['', '', ''],
      });

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('Knight fork');
      expect(screen.getByLabelText(/descriptionLabel/)).toHaveValue('Win the queen');
      // moveCount key is rendered through the translator stub, which stringifies params.
      expect(screen.getByText(/^moveCount:.*"count":3/)).toBeInTheDocument();

      const replay = screen.getByTestId('solution-replay');
      expect(replay).toHaveAttribute('data-fen', VALID_FEN);
      expect(replay).toHaveAttribute('data-move-count', '3');
      expect(replay).toHaveAttribute('data-sans', 'Nf3 Nc6 Bc4');
    });

    it('renders the resolved theme and chunk labels attached to the draft', () => {
      seedDraft({ themeIds: ['t1'], chunkIds: ['c1', 'c2'] });

      render(
        <CreatePuzzleDetailsForm
          availableThemes={[{ id: 't1', label: 'Pin' }] as unknown as ThemeOption[]}
          availableChunks={
            [
              { id: 'c1', label: 'Boden pattern' },
              { id: 'c2', label: 'Greek gift' },
            ] as unknown as ChunkOption[]
          }
        />
      );

      expect(screen.getByText('Pin')).toBeInTheDocument();
      expect(screen.getByText('Boden pattern')).toBeInTheDocument();
      expect(screen.getByText('Greek gift')).toBeInTheDocument();
    });

    it('end-to-end: a board-less theme in the draft renders the "No Image" fallback', () => {
      // Regression guard for the full client → PreviewTags → RelatedTagCard
      // chain: a theme whose resolved option has `previewFen: null` must show
      // the No Image placeholder rather than a blank thumbnail.
      seedDraft({ themeIds: ['t1'], chunkIds: [] });

      render(
        <CreatePuzzleDetailsForm
          availableThemes={
            [{ id: 't1', label: 'Decoy', previewFen: null }] as unknown as ThemeOption[]
          }
          availableChunks={[]}
        />
      );

      expect(screen.getByText('Decoy')).toBeInTheDocument();
      expect(screen.getByText('No Image')).toBeInTheDocument();
    });

    it('renders a skeleton placeholder before hydration settles', () => {
      // No draft seeded — the effect will call `router.replace` on next tick,
      // but synchronously the first render returns the skeleton branch
      // because `hydrated` starts false. We assert on the initial DOM.
      const { container } = render(
        <CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />
      );

      // Skeleton is a div with animate-pulse + bg-muted/30; no title / buttons.
      expect(container.querySelector('.animate-pulse')).toBeInTheDocument();
      expect(screen.queryByTestId('solution-replay')).not.toBeInTheDocument();
    });

    it('calls router.replace("/practice/puzzle/new") when no draft exists', async () => {
      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await waitFor(() => {
        expect(mockReplace).toHaveBeenCalledWith('/practice/puzzle/new');
      });
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe('Back to edit', () => {
    it('calls router.push("/practice/puzzle/new/solution") and does NOT clear the draft', async () => {
      seedDraft();

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await press('backCta');

      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
      // Draft remains intact so the solution step can rehydrate it.
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
    });
  });

  describe('Create action', () => {
    it('on success: clears the draft and pushes to the new puzzle result page with the position_created toast', async () => {
      seedDraft({ moves: ['Nf3'], notes: ['only move'] });
      mockCreatePuzzle.mockResolvedValue({ success: true, id: 'abc-123' });

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      // Payload shape matches what createPuzzle expects; notes stripped via
      // draftToSolutionMoves (blank → null).
      expect(mockCreatePuzzle).toHaveBeenCalledWith({
        fen: VALID_FEN,
        title: 'Preview Title',
        description: 'Preview description',
        solutionMoves: [{ san: 'Nf3', note: 'only move' }],
        themeIds: [],
        chunkIds: [],
        forkedFromId: null,
      });

      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/abc-123?toast=position_created');
    });

    it('on success with grantedRanks: stashes them for the RankAchievementModal on the puzzle page', async () => {
      // Publishing still runs rank evaluation, so a create can come back with
      // granted ranks (any rank whose other conditions were already met).
      // The modal on the destination page only sees them if the grant is
      // stashed before push().
      seedDraft();
      const grantedRanks = [{ slug: '2kyu', level: 40, color: '#2563eb' }];
      mockCreatePuzzle.mockResolvedValue({ success: true, id: 'abc-123', grantedRanks });

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/abc-123?toast=position_created');
      expect(takeGrantedRanks()).toEqual(grantedRanks);
    });

    it('on success without grantedRanks: stashes nothing', async () => {
      seedDraft();
      mockCreatePuzzle.mockResolvedValue({ success: true, id: 'abc-123' });

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      expect(mockPush).toHaveBeenCalled();
      expect(takeGrantedRanks()).toEqual([]);
    });

    it('passes description as null when the draft description is an empty string', async () => {
      seedDraft({ description: '' });
      mockCreatePuzzle.mockResolvedValue({ success: true, id: 'puzzle-1' });

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      expect(mockCreatePuzzle).toHaveBeenCalledWith(expect.objectContaining({ description: null }));
    });

    it('on action-returned error: surfaces the server-provided error, keeps the draft, stays on page', async () => {
      seedDraft();
      mockCreatePuzzle.mockResolvedValue({ error: 'rate_limit_exceeded' });

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      expect(screen.getByText('rate_limit_exceeded')).toBeInTheDocument();
      // Draft intact — the user should be able to retry.
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('on profileRequired: shows the translated copy, not the raw code', async () => {
      seedDraft();
      mockCreatePuzzle.mockResolvedValue({ error: 'profileRequired' });

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      // The identity translator echoes the resolved key, so seeing
      // `errors.profileRequired` (and not the bare `profileRequired` the
      // action returned) is what proves the code was looked up rather than
      // printed straight into the banner.
      expect(screen.getByText('errors.profileRequired')).toBeInTheDocument();
      expect(screen.queryByText('profileRequired')).not.toBeInTheDocument();
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('on thrown error: surfaces the generic createError message and keeps the draft', async () => {
      seedDraft();
      mockCreatePuzzle.mockRejectedValue(new Error('network down'));

      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      expect(screen.getByText('createError')).toBeInTheDocument();
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
      expect(mockPush).not.toHaveBeenCalled();
    });
  });
  describe('a saved draft (?draft=)', () => {
    it('publishes the puzzle through the draft, not by creating from the slot', async () => {
      vi.mocked(publishPositionDraft).mockResolvedValue({ success: true, id: 'abc-123' } as never);
      seedDraft({ moves: ['Nf3'], notes: [''], draftId: DRAFT_ID, draftRevision: 5 });
      window.history.replaceState(null, '', `/practice/puzzle/new/details?draft=${DRAFT_ID}`);
      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await press('publishCta');

      expect(publishPositionDraft).toHaveBeenCalledWith({
        id: DRAFT_ID,
        kind: 'puzzle',
        baseRevision: 5,
      });
      expect(mockCreatePuzzle).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/abc-123?toast=position_created')
      );
    });

    it('deletes the draft, and makes the content a new one only once it is changed', async () => {
      const newId = '33333333-3333-4333-8333-333333333333';
      vi.mocked(deletePositionDraft).mockResolvedValue({ success: true } as never);
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: newId,
        revision: 1,
      } as never);
      window.history.replaceState(null, '', `/practice/puzzle/new/details?draft=${DRAFT_ID}`);
      seedDraft({ draftId: DRAFT_ID, draftRevision: 3 });
      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await press('deleteDraft');
      await press('deleteConfirm');
      expect(deletePositionDraft).toHaveBeenCalledExactlyOnceWith({ id: DRAFT_ID });
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/practice/puzzle/new/details'));
      expect(screen.queryByRole('button', { name: 'deleteDraft' })).not.toBeInTheDocument();
      expect(createPositionDraft).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'Another' } });
      await waitFor(
        () =>
          expect(mockReplace).toHaveBeenLastCalledWith(
            `/practice/puzzle/new/details?draft=${newId}`
          ),
        { timeout: 8_000 }
      );
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
    }, 12_000);

    it('goes back to the solution step with the same ?draft=', async () => {
      seedDraft({ moves: ['Nf3'], notes: [''], draftId: DRAFT_ID, draftRevision: 5 });
      window.history.replaceState(null, '', `/practice/puzzle/new/details?draft=${DRAFT_ID}`);
      render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

      await press('backCta');

      expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new/solution?draft=${DRAFT_ID}`);
    });

    // Only the first step reads the draft from the server again; the solution
    // step would hand back the same slot, to be refused in the same way.
    it.each(['draftTagsChanged', 'draftConflict'])(
      'goes back to the first step once the publish was refused with %s',
      async (error) => {
        vi.mocked(publishPositionDraft).mockResolvedValue({ error } as never);
        seedDraft({ moves: ['Nf3'], notes: [''], draftId: DRAFT_ID, draftRevision: 5 });
        window.history.replaceState(null, '', `/practice/puzzle/new/details?draft=${DRAFT_ID}`);
        render(<CreatePuzzleDetailsForm availableThemes={[]} availableChunks={[]} />);

        await press('publishCta');
        await act(async () => {
          fireEvent.click(screen.getByRole('button', { name: 'backCta' }));
        });

        expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new?draft=${DRAFT_ID}`);
      }
    );
  });
});
