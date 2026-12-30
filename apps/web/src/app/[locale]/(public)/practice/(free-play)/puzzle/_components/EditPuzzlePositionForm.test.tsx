import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makePuzzleEditDraft } from '../__test-support__/puzzle-drafts';
import { editDraftStorageKey } from '../_lib/edit-draft-storage';
import type { PuzzleEditDraftV1 } from '../_lib/edit-draft-storage';
import { EditPuzzlePositionForm } from './EditPuzzlePositionForm';
import { mockPush, mockReplace } from './__test-support__/stable-router';

vi.mock('@/i18n/routing', async () => {
  const { stableRouter } = await import('./__test-support__/stable-router');
  return {
    useRouter: () => stableRouter,
  };
});

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext');

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_components/EditableChessBoard');

vi.mock('next-navigation-guard');

vi.mock('@/app/[locale]/_components/ConfirmationModal');

vi.mock('@/app/_components');

const POSITION_ID = '11111111-1111-1111-1111-111111111111';
const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const OTHER_VALID_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
/** Nf3 cannot be played here: the knight is gone. */
const NO_KNIGHT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 1';

function makeEditDraft(overrides: Partial<PuzzleEditDraftV1> = {}): PuzzleEditDraftV1 {
  return makePuzzleEditDraft({
    title: 'Mate in 1',
    description: 'Fork the king',
    moves: ['Nf3'],
    notes: [''],
    activeTab: 'fen',
    themeIds: ['theme-1'],
    chunkIds: ['chunk-1'],
    ...overrides,
  });
}

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  sessionStorage.clear();
});

const EDIT = `/practice/puzzle/${POSITION_ID}/edit`;
const storedDraft = () => JSON.parse(sessionStorage.getItem(editDraftStorageKey(POSITION_ID))!);

/** Opens the page during an edit, and sets the position to `fen`. */
function openWith(fen: string) {
  sessionStorage.setItem(editDraftStorageKey(POSITION_ID), JSON.stringify(makeEditDraft()));
  render(<EditPuzzlePositionForm positionId={POSITION_ID} />);
  fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: fen } });
}
const done = () => fireEvent.click(screen.getByRole('button', { name: 'done' }));

describe('EditPuzzlePositionForm', () => {
  it('gives way to the edit form when no edit is in progress', () => {
    render(<EditPuzzlePositionForm positionId={POSITION_ID} />);
    expect(mockReplace).toHaveBeenCalledExactlyOnceWith(EDIT);
    expect(screen.queryByRole('button', { name: 'done' })).not.toBeInTheDocument();
  });

  it('Done hands the position back with a solution that still fits, unasked', () => {
    openWith(OTHER_VALID_FEN);
    done();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockPush).toHaveBeenCalledExactlyOnceWith(EDIT);
    expect(storedDraft()).toMatchObject({
      fen: OTHER_VALID_FEN,
      moves: ['Nf3'],
      title: 'Mate in 1',
      themeIds: ['theme-1'],
    });
  });

  it('asks before a solution that no longer fits is cleared, then leads to it', () => {
    openWith(NO_KNIGHT_FEN);
    done();
    expect(screen.getByRole('dialog', { name: 'positionChangedConfirmTitle' })).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'positionChangedConfirmConfirm' }));
    expect(mockPush).toHaveBeenCalledExactlyOnceWith(`${EDIT}/solution`);
    expect(storedDraft()).toMatchObject({ fen: NO_KNIGHT_FEN, moves: [], notes: [] });
  });

  it('keeps the solution when that is declined', () => {
    openWith(NO_KNIGHT_FEN);
    done();
    fireEvent.click(screen.getByRole('button', { name: 'positionChangedConfirmCancel' }));
    expect(mockPush).not.toHaveBeenCalled();
    expect(storedDraft()).toMatchObject({ fen: VALID_FEN, moves: ['Nf3'] });
  });

  it('Cancel goes back without the change', () => {
    openWith(OTHER_VALID_FEN);
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(mockPush).toHaveBeenCalledExactlyOnceWith(EDIT);
    expect(storedDraft().fen).toBe(VALID_FEN);
  });

  it('refuses a position that is not one', () => {
    openWith('not a fen');
    done();
    expect(screen.getAllByText('positionInvalid').length).toBeGreaterThan(0);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
