import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import { makePuzzleEditDraft } from '../__test-support__/puzzle-drafts';
import { editDraftStorageKey } from '../_lib/edit-draft-storage';
import type { PuzzleEditDraftV1 } from '../_lib/edit-draft-storage';
import { EditPuzzleForm } from './EditPuzzleForm';
import { mockPush } from './__test-support__/stable-router';

vi.mock('@/i18n/routing', async () => {
  const { stableRouter } = await import('./__test-support__/stable-router');
  return {
    useRouter: () => stableRouter,
  };
});

vi.mock('@/i18n/use-safe-translations');

const { mockUpdatePuzzle, guard } = vi.hoisted(() => ({
  mockUpdatePuzzle: vi.fn(),
  guard: { enabled: false, active: false, accept: vi.fn(), reject: vi.fn() },
}));
vi.mock('../_actions/updatePuzzle', () => ({ updatePuzzle: mockUpdatePuzzle }));

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext');

// Integration-tested in its own suite.
vi.mock('./PuzzleSolutionReplay', () => ({
  PuzzleSolutionReplay: ({
    fen,
    solutionMoves,
  }: {
    fen: string;
    solutionMoves: Array<{ san: string }>;
  }) => (
    <div
      data-testid="solution-replay"
      data-fen={fen}
      data-sans={solutionMoves.map((m) => m.san).join(' ')}
    />
  ),
}));

vi.mock('next-navigation-guard', () => ({
  useNavigationGuard: ({ enabled }: { enabled: boolean }) => {
    guard.enabled = enabled;
    return guard;
  },
}));

// The shared stubs, plus a dialog this suite answers.
vi.mock('@/app/_components', async () => ({
  ...(await import('@/app/_components/__mocks__')),
  LocalizedUnsavedChangesDialog: ({ open, onConfirm }: { open: boolean; onConfirm: () => void }) =>
    open ? (
      <button type="button" onClick={onConfirm}>
        discard
      </button>
    ) : null,
}));

const POSITION_ID = '11111111-1111-1111-1111-111111111111';
const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const OTHER_VALID_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

const THEME: ThemeOption = {
  id: 'theme-1',
  label: 'Fork',
  slug: 'fork',
  category: 'tactic',
  previewFen: null,
  definition: null,
  reading: null,
  positions: [],
};
const CHUNK: ChunkOption = {
  id: 'chunk-1',
  label: 'Knight fork',
  slug: 'knight-fork',
  representativeFen: VALID_FEN,
  description: null,
  status: 'published',
};

function baseProps() {
  return {
    positionId: POSITION_ID,
    initial: {
      title: 'Mate in 1',
      description: 'Fork the king',
      fen: VALID_FEN,
      solutionMoves: [{ san: 'Nf3', note: null }],
      themes: [THEME],
      chunks: [CHUNK],
    },
    available: {
      themes: [THEME],
      chunks: [CHUNK],
    },
  };
}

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
  mockUpdatePuzzle.mockReset();
  mockUpdatePuzzle.mockResolvedValue({ success: true });
  guard.active = false;
  guard.accept.mockReset();
  sessionStorage.clear();
});

const saveButton = () => screen.getByRole('button', { name: 'submit' });
const storedDraft = () => sessionStorage.getItem(editDraftStorageKey(POSITION_ID));
function seedDraft(overrides: Partial<PuzzleEditDraftV1> = {}) {
  sessionStorage.setItem(
    editDraftStorageKey(POSITION_ID),
    JSON.stringify(makeEditDraft(overrides))
  );
}
const typeTitle = (value: string) =>
  fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value } });
const save = () =>
  act(async () => {
    fireEvent.click(saveButton());
  });

describe('EditPuzzleForm', () => {
  it('saves a changed title from this one page, leaving the tags alone', async () => {
    render(<EditPuzzleForm {...baseProps()} />);
    expect(saveButton()).toBeDisabled();

    typeTitle('Mate in one');
    await save();

    // No `themeIds` / `chunkIds`: a list that is sent replaces the stored one.
    expect(mockUpdatePuzzle).toHaveBeenCalledExactlyOnceWith({
      id: POSITION_ID,
      fen: VALID_FEN,
      title: 'Mate in one',
      description: 'Fork the king',
      solutionMoves: [{ san: 'Nf3', note: null }],
    });
    expect(mockPush).toHaveBeenCalledExactlyOnceWith(
      `/practice/puzzle/${POSITION_ID}?toast=puzzle_updated`
    );
  });

  it('sends an emptied description as null', async () => {
    render(<EditPuzzleForm {...baseProps()} />);
    fireEvent.change(screen.getByLabelText(/descriptionLabel/), { target: { value: '' } });
    await save();
    expect(mockUpdatePuzzle).toHaveBeenCalledWith(expect.objectContaining({ description: null }));
  });

  it('refuses an empty title without saving', async () => {
    render(<EditPuzzleForm {...baseProps()} />);
    typeTitle('  ');
    await save();
    expect(screen.getByText('titleRequired')).toBeInTheDocument();
    expect(mockUpdatePuzzle).not.toHaveBeenCalled();
  });

  it('does not save when nothing changed, even with Enter in the title', () => {
    const { container } = render(<EditPuzzleForm {...baseProps()} />);
    fireEvent.submit(container.querySelector('form')!);
    expect(mockUpdatePuzzle).not.toHaveBeenCalled();
  });

  it.each([
    [/^position/, 'position'],
    [/^solution/, 'solution'],
  ])('hands the form over to the page that changes one part: %s', (name, path) => {
    render(<EditPuzzleForm {...baseProps()} />);
    typeTitle('Edited');
    fireEvent.click(screen.getByRole('button', { name }));

    expect(mockPush).toHaveBeenCalledExactlyOnceWith(
      `/practice/puzzle/${POSITION_ID}/edit/${path}`
    );
    expect(JSON.parse(storedDraft()!)).toMatchObject({
      title: 'Edited',
      fen: VALID_FEN,
      moves: ['Nf3'],
      themeIds: ['theme-1'],
      chunkIds: ['chunk-1'],
    });
  });

  it('takes over what those pages changed, and saves everything at once', async () => {
    seedDraft({ title: 'Edited', fen: OTHER_VALID_FEN, notes: ['develops'], themeIds: [] });
    render(<EditPuzzleForm {...baseProps()} />);

    expect(screen.getByLabelText(/titleLabel/)).toHaveValue('Edited');
    expect(screen.getByTestId('solution-replay')).toHaveAttribute('data-fen', OTHER_VALID_FEN);
    await save();

    expect(mockUpdatePuzzle).toHaveBeenCalledExactlyOnceWith({
      id: POSITION_ID,
      fen: OTHER_VALID_FEN,
      title: 'Edited',
      description: 'Fork the king',
      solutionMoves: [{ san: 'Nf3', note: 'develops' }],
      themeIds: [],
    });
    expect(storedDraft()).toBeNull();
  });

  it('keeps a tag that is attached but no longer offered', async () => {
    const props = baseProps();
    seedDraft({ title: 'Edited' });
    render(<EditPuzzleForm {...props} available={{ themes: [], chunks: [] }} />);
    await save();
    const sent = mockUpdatePuzzle.mock.calls[0]![0];
    expect(sent).not.toHaveProperty('themeIds');
    expect(sent).not.toHaveProperty('chunkIds');
  });

  it('asks for the solution a changed position has cleared', async () => {
    seedDraft({ fen: OTHER_VALID_FEN, moves: [], notes: [] });
    render(<EditPuzzleForm {...baseProps()} />);
    await save();
    expect(mockUpdatePuzzle).not.toHaveBeenCalled();
    const row = screen.getByRole('button', { name: /^solution/ });
    expect(row).toHaveTextContent('solutionRequired');
    expect(row).toHaveFocus();
  });

  it('drops a draft that changes nothing', () => {
    seedDraft();
    render(<EditPuzzleForm {...baseProps()} />);
    expect(storedDraft()).toBeNull();
    expect(guard.enabled).toBe(false);
  });

  it('asks before changes are lost, and drops them for good once discarded', () => {
    seedDraft({ title: 'Edited' });
    guard.active = true;
    render(<EditPuzzleForm {...baseProps()} />);
    expect(guard.enabled).toBe(true);
    expect(storedDraft()).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'discard' }));
    expect(guard.accept).toHaveBeenCalledOnce();
    expect(storedDraft()).toBeNull();
  });

  it('stays with the changes when the server refuses them', async () => {
    mockUpdatePuzzle.mockResolvedValue({ error: 'rate_limit_exceeded' });
    render(<EditPuzzleForm {...baseProps()} />);
    typeTitle('Edited');
    await save();
    expect(screen.getByText('rate_limit_exceeded')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
    expect(saveButton()).toBeEnabled();
  });

  it('says so when the request fails', async () => {
    mockUpdatePuzzle.mockRejectedValue(new Error('network down'));
    render(<EditPuzzleForm {...baseProps()} />);
    typeTitle('Edited');
    await save();
    expect(screen.getByText('saveError')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
