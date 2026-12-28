import type { ReactNode } from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { createPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft';
import { savePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft';
import {
  forgetServerCopies,
  trackLeavingSave,
} from '@/app/[locale]/(public)/practice/(free-play)/_lib/leaving-saves';

import { makePuzzleDraft } from '../__test-support__/puzzle-drafts';
import { DRAFT_STORAGE_KEY } from '../_lib/draft-storage';
import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import { CreatePuzzleSolutionForm } from './CreatePuzzleSolutionForm';
import { mockPush, mockReplace } from './__test-support__/stable-router';

vi.mock('@/i18n/routing', async () => {
  const { stableRouter } = await import('./__test-support__/stable-router');
  return {
    useRouter: () => stableRouter,
    Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
      <a href={href} {...rest}>
        {children}
      </a>
    ),
  };
});

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext');

vi.mock('@/app/[locale]/_components/MoveInputPanel', () => ({
  MoveInputPanel: ({
    disabled,
    onSubmit,
  }: {
    disabled?: boolean;
    onSubmit: (move: string) => boolean | void | Promise<void>;
  }) => (
    <div data-testid="move-input-panel" data-disabled={disabled ? 'true' : 'false'}>
      <input type="hidden" data-testid="stub-move-value" defaultValue="" />
      <button
        type="button"
        data-testid="stub-submit"
        onClick={(e) => {
          const input = (e.currentTarget as HTMLElement).parentElement?.querySelector(
            '[data-testid="stub-move-value"]'
          ) as HTMLInputElement | null;
          onSubmit(input?.value ?? '');
        }}
      />
    </div>
  ),
}));

vi.mock('next-navigation-guard');

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft', () => ({
  createPositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft', () => ({
  savePositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft', () => ({
  deletePositionDraft: vi.fn(),
}));

// The shared stubs, plus a board this suite drives.
vi.mock('@/app/_components', async () => ({
  ...(await import('@/app/_components/__mocks__')),
  ChessBoard: ({ fen, onMove }: { fen: string; onMove?: (san: string) => void }) => (
    <div data-testid="chess-board" data-fen={fen} data-interactive={onMove ? 'true' : 'false'}>
      {onMove && (
        <button type="button" data-testid="stub-board-move" onClick={() => onMove('Nf3')}>
          simulate drag move
        </button>
      )}
    </div>
  ),
}));

const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function makeDraft(overrides: Partial<PuzzleDraftV1> = {}): PuzzleDraftV1 {
  return makePuzzleDraft({
    title: 'Mate in 1',
    activeTab: 'fen',
    ...overrides,
  });
}

function seedMoveValue(value: string) {
  const input = screen.getByTestId('stub-move-value') as HTMLInputElement;
  input.value = value;
}

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  // By default the work stays without a draft, carried by the slot alone.
  vi.mocked(createPositionDraft).mockReset().mockResolvedValue({ error: 'draftLimitReached' });
  vi.mocked(savePositionDraft).mockReset();
  forgetServerCopies();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
});

const DRAFT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_DRAFT_ID = '33333333-3333-4333-8333-333333333333';

/** Open the step as `/new/solution?draft=<id>` with a slot naming that draft. */
function openAttached(overrides: Partial<PuzzleDraftV1> = {}) {
  window.history.replaceState(null, '', `/practice/puzzle/new/solution?draft=${DRAFT_ID}`);
  sessionStorage.setItem(
    DRAFT_STORAGE_KEY,
    JSON.stringify(makeDraft({ draftId: DRAFT_ID, draftRevision: 3, ...overrides }))
  );
  render(<CreatePuzzleSolutionForm />);
}

/** Keeps the draft from opening, as a save still on its way from the page before does. */
function holdOpening() {
  let sent!: () => void;
  trackLeavingSave('puzzle', DRAFT_ID, new Promise<void>((resolve) => (sent = resolve)));
  onTestFinished(() => sent());
  return () => act(async () => sent());
}

function enterMove(san: string) {
  seedMoveValue(san);
  fireEvent.click(screen.getByTestId('stub-submit'));
}

function readSlot(): PuzzleDraftV1 {
  return JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!) as PuzzleDraftV1;
}

describe('CreatePuzzleSolutionForm', () => {
  it('redirects to /new when no draft exists on mount', async () => {
    render(<CreatePuzzleSolutionForm />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/practice/puzzle/new');
    });
    expect(screen.queryByTestId('chess-board')).not.toBeInTheDocument();
  });

  it('hydrates the board (showing the position after entered moves) and the move list from the draft', () => {
    sessionStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify(makeDraft({ moves: ['Nf3', 'e5'], notes: ['develop', ''] }))
    );

    render(<CreatePuzzleSolutionForm />);

    const board = screen.getByTestId('chess-board');
    // The board now shows the position AFTER the entered moves, not the
    // frozen starting FEN — it must have advanced past the starting position.
    expect(board.getAttribute('data-fen')).not.toBe(VALID_FEN);
    expect(board).toHaveAttribute('data-interactive', 'true');
    expect(screen.getByText(/^2\s*\/\s*20$/)).toBeInTheDocument();
  });

  it('renders no board/FEN tabs or side-to-move toggle — position editing is not part of this step', () => {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
    const { container } = render(<CreatePuzzleSolutionForm />);

    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.querySelector('[role="radiogroup"]')).toBeNull();
    expect(screen.queryByLabelText('fenLabel')).not.toBeInTheDocument();
  });

  it('dragging a move on the board (simulated) appends it just like typing one', () => {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
    render(<CreatePuzzleSolutionForm />);

    fireEvent.click(screen.getByTestId('stub-board-move'));

    expect(screen.getByText(/^1\s*\/\s*20$/)).toBeInTheDocument();
  });

  it('the board is not interactive once the max move count is reached', () => {
    const fullMoves = Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 'Nf3' : 'Nc6'));
    sessionStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify(makeDraft({ moves: fullMoves, notes: fullMoves.map(() => '') }))
    );

    render(<CreatePuzzleSolutionForm />);

    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'false');
  });

  it('locks further input once the entered move delivers checkmate, and Undo unlocks it again', () => {
    // White rook on e1, black king boxed in on g8 by its own pawns — Re8
    // (chess.js normalizes the SAN to "Re8#") is checkmate in one.
    const MATE_IN_ONE_FEN = '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1';
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft({ fen: MATE_IN_ONE_FEN })));
    render(<CreatePuzzleSolutionForm />);

    seedMoveValue('Re8');
    fireEvent.click(screen.getByTestId('stub-submit'));

    expect(screen.getByText('checkmateReached')).toBeInTheDocument();
    expect(screen.queryByTestId('move-input-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'false');
    // The move list shows the engine-normalized SAN, including "#" — not
    // whatever the author actually typed ("Re8").
    expect(screen.getAllByText('Re8#').length).toBeGreaterThan(0);

    // Undo (remove the last/mating move) restores editability.
    fireEvent.click(screen.getByRole('button', { name: 'removeLastMove' }));

    expect(screen.queryByText('checkmateReached')).not.toBeInTheDocument();
    expect(screen.getByTestId('move-input-panel')).toBeInTheDocument();
    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'true');
  });

  it('locks further input once the entered move delivers stalemate, naming that and not checkmate', () => {
    // White queen on g5, the lone black king on h8: Qg6 leaves it no move.
    const STALEMATE_IN_ONE_FEN = '7k/8/8/6Q1/8/8/8/K7 w - - 0 1';
    sessionStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify(makeDraft({ fen: STALEMATE_IN_ONE_FEN }))
    );
    render(<CreatePuzzleSolutionForm />);

    enterMove('Qg6');

    expect(screen.getByText('noMovesLeft')).toBeInTheDocument();
    expect(screen.queryByText('checkmateReached')).not.toBeInTheDocument();
    expect(screen.queryByTestId('move-input-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'removeLastMove' }));

    expect(screen.queryByText('noMovesLeft')).not.toBeInTheDocument();
    expect(screen.getByTestId('move-input-panel')).toBeInTheDocument();
  });

  it('Back persists newly-entered moves to the draft and navigates to /new?resumed=1', async () => {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
    render(<CreatePuzzleSolutionForm />);

    seedMoveValue('Nf3');
    fireEvent.click(screen.getByTestId('stub-submit'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'backToPosition' }));
    });

    expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new?resumed=1');
    const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
    expect(parsed.moves).toEqual(['Nf3']);
  });

  it('Continue is disabled while no moves are entered', () => {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
    render(<CreatePuzzleSolutionForm />);

    expect(screen.getByRole('button', { name: 'continueToDetails' })).toBeDisabled();
  });

  it('Continue writes the draft and navigates to /new/details once a move is entered', async () => {
    sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
    render(<CreatePuzzleSolutionForm />);

    seedMoveValue('Nf3');
    fireEvent.click(screen.getByTestId('stub-submit'));

    const continueBtn = screen.getByRole('button', { name: 'continueToDetails' });
    expect(continueBtn).not.toBeDisabled();
    await act(async () => {
      fireEvent.click(continueBtn);
    });

    expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/details');
    const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
    expect(parsed.moves).toEqual(['Nf3']);
  });

  it('stepping back through the line shows the earlier position and locks move entry', () => {
    sessionStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify(makeDraft({ moves: ['Nf3', 'e5'], notes: ['', ''] }))
    );
    render(<CreatePuzzleSolutionForm />);

    const tipFen = screen.getByTestId('chess-board').getAttribute('data-fen');

    fireEvent.click(screen.getByRole('button', { name: 'previousMove' }));

    const board = screen.getByTestId('chess-board');
    expect(board.getAttribute('data-fen')).not.toBe(tipFen);
    expect(board).toHaveAttribute('data-interactive', 'false');
    expect(screen.getByText('viewingHistory')).toBeInTheDocument();
    expect(screen.queryByTestId('move-input-panel')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'goToStart' }));
    expect(screen.getByTestId('chess-board').getAttribute('data-fen')).toBe(VALID_FEN);

    fireEvent.click(screen.getByRole('button', { name: 'goToEnd' }));
    expect(screen.getByTestId('chess-board').getAttribute('data-fen')).toBe(tipFen);
    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'true');
    expect(screen.getByTestId('move-input-panel')).toBeInTheDocument();
  });

  it('clicking a move in the horizontal move list jumps there; removing the last move snaps back to the tip', () => {
    sessionStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify(makeDraft({ moves: ['Nf3', 'e5'], notes: ['', ''] }))
    );
    render(<CreatePuzzleSolutionForm />);

    const tipFen = screen.getByTestId('chess-board').getAttribute('data-fen');

    // The horizontal strip renders each SAN as a clickable button.
    fireEvent.click(screen.getByRole('button', { name: 'Nf3' }));
    const ply1Fen = screen.getByTestId('chess-board').getAttribute('data-fen');
    expect(ply1Fen).not.toBe(tipFen);
    expect(ply1Fen).not.toBe(VALID_FEN);
    expect(screen.getByText('viewingHistory')).toBeInTheDocument();

    // Removing the last move acts on the line's end and snaps the view back
    // to the (new) tip — which is the very ply that was being browsed.
    fireEvent.click(screen.getByRole('button', { name: 'removeLastMove' }));
    expect(screen.getByTestId('chess-board').getAttribute('data-fen')).toBe(ply1Fen);
    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'true');
    expect(screen.queryByText('viewingHistory')).not.toBeInTheDocument();
    expect(screen.getByTestId('move-input-panel')).toBeInTheDocument();
  });
  describe('a saved draft (?draft=)', () => {
    it("sends the author back to the first step of the URL's draft when the slot names another", async () => {
      window.history.replaceState(null, '', `/practice/puzzle/new/solution?draft=${DRAFT_ID}`);
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ draftId: OTHER_DRAFT_ID, draftRevision: 1 }))
      );
      render(<CreatePuzzleSolutionForm />);

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith(`/practice/puzzle/new?draft=${DRAFT_ID}`)
      );
      expect(screen.queryByTestId('chess-board')).not.toBeInTheDocument();
    });

    it('does not take a slot that names a draft when the URL has no ?draft=', async () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ draftId: DRAFT_ID, draftRevision: 3 }))
      );
      render(<CreatePuzzleSolutionForm />);

      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/practice/puzzle/new'));
    });

    it('saves a move added while the draft is still opening', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      const opening = holdOpening();
      openAttached({ moves: ['Nf3'], notes: ['develop'] });
      enterMove('e5');
      expect(screen.getByRole('button', { name: 'continueToDetails' })).toBeDisabled();
      await opening();

      expect(savePositionDraft).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          baseRevision: 3,
          payload: expect.objectContaining({
            solution: [
              { san: 'Nf3', note: 'develop' },
              { san: 'e5', note: '' },
            ],
          }),
        })
      );
      expect(screen.getByRole('button', { name: 'continueToDetails' })).toBeEnabled();
    });

    it('autosaves a move added to the solution', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      openAttached({ moves: ['Nf3'], notes: ['develop'] });
      await act(async () => {});

      enterMove('e5');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });

      await waitFor(() =>
        expect(savePositionDraft).toHaveBeenCalledWith(
          expect.objectContaining({
            id: DRAFT_ID,
            baseRevision: 3,
            payload: expect.objectContaining({
              solution: [
                { san: 'Nf3', note: 'develop' },
                { san: 'e5', note: '' },
              ],
            }),
          })
        )
      );
      // The slot follows the revision the server took, with the solution on screen.
      await waitFor(() => expect(readSlot()).toMatchObject({ draftRevision: 4 }));
      expect(readSlot().moves).toEqual(['Nf3', 'e5']);
    });

    it('saves before moving to the details and carries ?draft= there', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      openAttached();
      await act(async () => {});
      enterMove('Nf3');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueToDetails' }));
      });

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new/details?draft=${DRAFT_ID}`)
      );
      expect(vi.mocked(savePositionDraft).mock.invocationCallOrder[0]).toBeLessThan(
        mockPush.mock.invocationCallOrder[0]!
      );
      expect(readSlot()).toMatchObject({ moves: ['Nf3'], draftId: DRAFT_ID, draftRevision: 4 });
    });

    it('stays on the step when the save did not reach the server, and says so', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      openAttached();
      await act(async () => {});
      enterMove('Nf3');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueToDetails' }));
      });

      await waitFor(() => expect(savePositionDraft).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('statusError'));
      expect(mockPush).not.toHaveBeenCalled();
      expect(readSlot().moves).toEqual([]);
    });

    it('still goes Back when the save failed, keeping the solution in the slot', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      openAttached();
      await act(async () => {});
      enterMove('Nf3');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'backToPosition' }));
      });

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new?draft=${DRAFT_ID}&resumed=1`)
      );
      expect(savePositionDraft).toHaveBeenCalled();
      expect(readSlot()).toMatchObject({ moves: ['Nf3'], draftId: DRAFT_ID });
    });

    it('becomes a draft with the first move of work that came without one', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      });
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzleSolutionForm />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(createPositionDraft).not.toHaveBeenCalled();

      enterMove('Nf3');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });

      expect(createPositionDraft).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith(`/practice/puzzle/new/solution?draft=${DRAFT_ID}`);
      expect(readSlot()).toMatchObject({ moves: ['Nf3'], draftId: DRAFT_ID, draftRevision: 1 });
    });

    it('leaves deleting the draft to the last step', async () => {
      openAttached();
      await act(async () => {});
      expect(screen.queryByRole('button', { name: 'deleteDraft' })).not.toBeInTheDocument();
    });
  });
});
