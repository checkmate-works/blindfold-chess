import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makePuzzleEditDraft } from '../__test-support__/puzzle-drafts';
import { editDraftStorageKey } from '../_lib/edit-draft-storage';
import type { PuzzleEditDraftV1 } from '../_lib/edit-draft-storage';
import { EditPuzzleSolutionForm } from './EditPuzzleSolutionForm';
import { mockPush, mockReplace } from './__test-support__/stable-router';

vi.mock('@/i18n/routing', async () => {
  const { stableRouter } = await import('./__test-support__/stable-router');
  return {
    useRouter: () => stableRouter,
  };
});

vi.mock('@/i18n/use-safe-translations');

const { mockUpdatePuzzle } = vi.hoisted(() => ({ mockUpdatePuzzle: vi.fn() }));
vi.mock('../_actions/updatePuzzle', () => ({
  updatePuzzle: mockUpdatePuzzle,
}));

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext');

vi.mock('next-navigation-guard');

// The shared stubs, plus a board this suite drives.
vi.mock('@/app/_components', async () => ({
  ...(await import('@/app/_components/__mocks__')),
  ChessBoard: ({ fen, onMove }: { fen: string; onMove?: (san: string) => void }) => (
    <div data-testid="chess-board" data-fen={fen} data-interactive={onMove ? 'true' : 'false'}>
      {onMove && (
        <input data-testid="stub-board-move" onChange={(e) => onMove(e.currentTarget.value)} />
      )}
    </div>
  ),
}));

const POSITION_ID = '11111111-1111-1111-1111-111111111111';
const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function makeEditDraft(overrides: Partial<PuzzleEditDraftV1> = {}): PuzzleEditDraftV1 {
  return makePuzzleEditDraft({
    title: 'Mate in 1',
    description: 'Fork the king',
    activeTab: 'fen',
    themeIds: ['theme-1'],
    ...overrides,
  });
}

/** Plays a move on the stubbed board, which hands over its SAN as the real one does. */
function enterMove(san: string) {
  fireEvent.change(screen.getByTestId('stub-board-move'), { target: { value: san } });
}

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockUpdatePuzzle.mockReset();
  sessionStorage.clear();
});

describe('EditPuzzleSolutionForm', () => {
  it('redirects to /edit when no edit draft exists on mount', async () => {
    render(<EditPuzzleSolutionForm positionId={POSITION_ID} />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(`/practice/puzzle/${POSITION_ID}/edit`);
    });
    expect(screen.queryByTestId('chess-board')).not.toBeInTheDocument();
  });

  it('hydrates the board (showing the position after entered moves) and the move list from the edit draft', () => {
    sessionStorage.setItem(
      editDraftStorageKey(POSITION_ID),
      JSON.stringify(makeEditDraft({ moves: ['Nf3', 'e5'], notes: ['', ''] }))
    );

    render(<EditPuzzleSolutionForm positionId={POSITION_ID} />);

    const board = screen.getByTestId('chess-board');
    expect(board.getAttribute('data-fen')).not.toBe(VALID_FEN);
    expect(board).toHaveAttribute('data-interactive', 'true');
    expect(screen.getByText(/^2\s*\/\s*20$/)).toBeInTheDocument();
  });

  it('a move played on the board is appended to the solution', () => {
    sessionStorage.setItem(editDraftStorageKey(POSITION_ID), JSON.stringify(makeEditDraft()));
    render(<EditPuzzleSolutionForm positionId={POSITION_ID} />);

    enterMove('Nf3');

    expect(screen.getByText(/^1\s*\/\s*20$/)).toBeInTheDocument();
  });

  it('locks further input once the entered move delivers checkmate, and Undo unlocks it again', () => {
    // White rook on e1, black king boxed in on g8 by its own pawns — Re8
    // (chess.js normalizes the SAN to "Re8#") is checkmate in one.
    const MATE_IN_ONE_FEN = '6k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1';
    sessionStorage.setItem(
      editDraftStorageKey(POSITION_ID),
      JSON.stringify(makeEditDraft({ fen: MATE_IN_ONE_FEN }))
    );
    render(<EditPuzzleSolutionForm positionId={POSITION_ID} />);

    enterMove('Re8');

    expect(screen.getByText('checkmateReached')).toBeInTheDocument();
    expect(screen.queryByText('boardMoveHint')).not.toBeInTheDocument();
    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'false');
    expect(screen.getAllByText('Re8#').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'removeLastMove' }));

    expect(screen.queryByText('checkmateReached')).not.toBeInTheDocument();
    expect(screen.getByText('boardMoveHint')).toBeInTheDocument();
    expect(screen.getByTestId('chess-board')).toHaveAttribute('data-interactive', 'true');
  });

  it('Back persists newly-entered moves to the edit draft and navigates to /edit', () => {
    sessionStorage.setItem(editDraftStorageKey(POSITION_ID), JSON.stringify(makeEditDraft()));
    render(<EditPuzzleSolutionForm positionId={POSITION_ID} />);

    enterMove('Nf3');
    fireEvent.click(screen.getByRole('button', { name: 'backToPosition' }));

    expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/${POSITION_ID}/edit`);
    const parsed = JSON.parse(sessionStorage.getItem(editDraftStorageKey(POSITION_ID))!);
    expect(parsed.moves).toEqual(['Nf3']);
    expect(mockUpdatePuzzle).not.toHaveBeenCalled();
  });

  it('Preview is disabled while no moves are entered', () => {
    sessionStorage.setItem(editDraftStorageKey(POSITION_ID), JSON.stringify(makeEditDraft()));
    render(<EditPuzzleSolutionForm positionId={POSITION_ID} />);

    expect(screen.getByRole('button', { name: 'continueToPreview' })).toBeDisabled();
  });

  it('Preview persists newly-entered moves to the edit draft and navigates to /edit/preview — without saving to the server', () => {
    sessionStorage.setItem(
      editDraftStorageKey(POSITION_ID),
      JSON.stringify(makeEditDraft({ themeIds: ['theme-1'], chunkIds: ['chunk-1'] }))
    );

    render(<EditPuzzleSolutionForm positionId={POSITION_ID} />);

    enterMove('Nf3');

    const previewBtn = screen.getByRole('button', { name: 'continueToPreview' });
    expect(previewBtn).not.toBeDisabled();
    fireEvent.click(previewBtn);

    expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/${POSITION_ID}/edit/preview`);
    // The save-to-server now happens on the preview step, not here.
    expect(mockUpdatePuzzle).not.toHaveBeenCalled();
    const parsed = JSON.parse(sessionStorage.getItem(editDraftStorageKey(POSITION_ID))!);
    expect(parsed.moves).toEqual(['Nf3']);
    expect(parsed.themeIds).toEqual(['theme-1']);
    expect(parsed.chunkIds).toEqual(['chunk-1']);
  });
});
