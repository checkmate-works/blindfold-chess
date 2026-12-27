import type { ReactNode } from 'react';

import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChunkOption } from '@/lib/chunks/types';
import type { PositionDraftSeed } from '@/lib/position-drafts/load-for-page';
import type { ThemeOption } from '@/lib/themes/types';

import { createPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft';
import { deletePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft';
import { savePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft';

import { makePuzzleDraft } from '../__test-support__/puzzle-drafts';
import { DRAFT_STORAGE_KEY } from '../_lib/draft-storage';
import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import { CreatePuzzlePositionForm } from './CreatePuzzlePositionForm';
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

// `?resumed=1` detection. Individual tests override via mockSearchParamsGet.
const { mockSearchParamsGet } = vi.hoisted(() => ({
  mockSearchParamsGet: vi.fn((_key: string): string | null => null),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: mockSearchParamsGet }),
}));

vi.mock('@/i18n/use-safe-translations');
// The draft save bar confirms a save with a toast.
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext');

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_components/EditableChessBoard');

// Spied so the unsaved-changes tests can read the `enabled` flag the form
// derives from `isDirty` — the dialog itself is stubbed out below, so this
// is the only observable signal of the guard's state.
const { mockNavigationGuard } = vi.hoisted(() => ({
  mockNavigationGuard: vi.fn((_options: { enabled: boolean }) => ({
    active: false,
    accept: () => {},
    reject: () => {},
  })),
}));
vi.mock('next-navigation-guard', () => ({
  useNavigationGuard: mockNavigationGuard,
}));

/** The `enabled` flag from the most recent render — i.e. the current isDirty. */
function guardEnabled(): boolean {
  const calls = mockNavigationGuard.mock.calls;
  return calls[calls.length - 1]![0].enabled;
}

vi.mock('@/app/[locale]/_components/ConfirmationModal');

vi.mock('@/app/_components');

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft', () => ({
  createPositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft', () => ({
  savePositionDraft: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft', () => ({
  deletePositionDraft: vi.fn(),
}));

const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const OTHER_VALID_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

const FORK_SOURCE_ID = '11111111-1111-1111-1111-111111111111';

function makeForkSeed() {
  return {
    sourceId: FORK_SOURCE_ID,
    sourceTitle: 'Source Puzzle',
    sourceType: 'puzzle' as const,
    fen: VALID_FEN,
    title: 'Source Puzzle',
    description: 'Source description',
    moves: ['Nf3'],
    notes: ['develop'],
    themeIds: [],
    chunkIds: [],
  };
}

function makeDraft(overrides: Partial<PuzzleDraftV1> = {}): PuzzleDraftV1 {
  return makePuzzleDraft({
    title: 'Mate in 1',
    description: 'Fork the king',
    moves: ['Nf3'],
    notes: ['develop'],
    activeTab: 'fen',
    ...overrides,
  });
}

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockSearchParamsGet.mockReset();
  mockSearchParamsGet.mockReturnValue(null);
  mockNavigationGuard.mockClear();
  vi.mocked(createPositionDraft).mockReset();
  vi.mocked(savePositionDraft).mockReset();
  sessionStorage.clear();
  localStorage.clear();
});

const DRAFT_ID = '22222222-2222-4222-8222-222222222222';

function makePayload(overrides: Partial<PositionDraftPayload> = {}): PositionDraftPayload {
  return {
    version: 1,
    fen: VALID_FEN,
    title: 'Server title',
    description: 'Server description',
    themeIds: [],
    chunkIds: [],
    forkedFromId: null,
    solution: [{ san: 'Nf3', note: 'develop' }],
    ...overrides,
  };
}

function makeSeed(overrides: Partial<PositionDraftSeed> = {}): PositionDraftSeed {
  return {
    id: DRAFT_ID,
    revision: 3,
    updatedAt: '2026-12-13T00:00:00.000Z',
    payload: makePayload(),
    references: { droppedThemeIds: [], droppedChunkIds: [], forkSource: 'none' },
    ...overrides,
  };
}

function readSlot(): PuzzleDraftV1 | null {
  const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
  return raw === null ? null : (JSON.parse(raw) as PuzzleDraftV1);
}

describe('CreatePuzzlePositionForm', () => {
  describe('Continue flow', () => {
    it('writes a draft to sessionStorage and pushes to /new/solution', () => {
      render(<CreatePuzzlePositionForm />);

      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: VALID_FEN } });
      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'Mate in 1' } });

      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));

      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw!);
      expect(parsed).toMatchObject({ version: 1, fen: VALID_FEN, title: 'Mate in 1', moves: [] });

      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
    });

    it('stays clickable while incomplete and names the missing requirement', () => {
      // A disabled Continue would be silent about WHICH requirement is
      // unmet, so the button stays live and the gate reports per control.
      render(<CreatePuzzlePositionForm />);
      const continueButton = screen.getByRole('button', { name: 'continueToSolution' });
      expect(continueButton).not.toBeDisabled();

      fireEvent.click(continueButton);
      expect(screen.getByRole('alert')).toHaveTextContent('positionInvalid');

      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: VALID_FEN } });
      fireEvent.click(continueButton);
      expect(screen.getByRole('alert')).toHaveTextContent('titleRequired');
      expect(document.activeElement).toBe(screen.getByLabelText(/titleLabel/));

      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'Titled' } });
      fireEvent.click(continueButton);
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
    });

    it('clicking Continue with no title set does not navigate or write a draft', () => {
      render(<CreatePuzzlePositionForm />);

      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: VALID_FEN } });

      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));

      expect(mockPush).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    });

    it('stays on the form and surfaces draftWriteFailed when sessionStorage.setItem throws', () => {
      render(<CreatePuzzlePositionForm />);

      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: VALID_FEN } });
      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'quota test' } });

      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota exceeded');
      });
      try {
        fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      } finally {
        spy.mockRestore();
      }

      expect(mockPush).not.toHaveBeenCalled();
      expect(screen.getByText('draftWriteFailed')).toBeInTheDocument();
    });
  });

  describe('position-changed confirmation', () => {
    it('does not prompt when the position is unchanged from the hydrated draft', () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm />);

      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));

      expect(
        screen.queryByRole('dialog', { name: 'positionChangedConfirmTitle' })
      ).not.toBeInTheDocument();
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
      const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
      expect(parsed.moves).toEqual(['Nf3']);
    });

    it('prompts and, on cancel, leaves the carried-through moves untouched', () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm />);

      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: OTHER_VALID_FEN } });
      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));

      expect(
        screen.getByRole('dialog', { name: 'positionChangedConfirmTitle' })
      ).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'positionChangedConfirmCancel' }));
      expect(
        screen.queryByRole('dialog', { name: 'positionChangedConfirmTitle' })
      ).not.toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('regression: confirming clears the carried-through moves and writes the new position', () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm />);

      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: OTHER_VALID_FEN } });
      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      fireEvent.click(screen.getByRole('button', { name: 'positionChangedConfirmConfirm' }));

      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
      const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
      expect(parsed.fen).toBe(OTHER_VALID_FEN);
      expect(parsed.moves).toEqual([]);
      expect(parsed.notes).toEqual([]);
    });
  });

  describe('hydration from existing draft', () => {
    it('hydrates fields and shows the draft-restored banner on a cold hit', () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Hydrated title', description: 'Hydrated desc' }))
      );

      render(<CreatePuzzlePositionForm />);

      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('Hydrated title');
      expect(screen.getByLabelText(/descriptionLabel/)).toHaveValue('Hydrated desc');
      expect(screen.getByLabelText('fenLabel')).toHaveValue(VALID_FEN);
      expect(screen.getByRole('status')).toHaveTextContent('draftRestoredBanner');
    });

    it('suppresses the banner (but still hydrates) when ?resumed=1 and strips the param', () => {
      mockSearchParamsGet.mockImplementation((key: string) => (key === 'resumed' ? '1' : null));
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Resumed title' }))
      );

      render(<CreatePuzzlePositionForm />);

      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('Resumed title');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(mockReplace).toHaveBeenCalledWith('/practice/puzzle/new');
    });

    it('clicking Discard opens the confirmation modal, and confirming resets the form and slot', () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Before reset' }))
      );

      render(<CreatePuzzlePositionForm />);

      fireEvent.click(screen.getByRole('button', { name: 'draftRestoredDiscard' }));
      fireEvent.click(screen.getByRole('button', { name: 'startOverConfirm' }));

      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });

  describe('field order', () => {
    it('renders TagPicker before the Continue button', () => {
      const { container } = render(<CreatePuzzlePositionForm />);

      const tagPickerSection = screen.getByText('section');
      const continueButton = screen.getByRole('button', { name: 'continueToSolution' });
      const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;
      expect(tagPickerSection.compareDocumentPosition(continueButton) & FOLLOWING).toBe(FOLLOWING);
      expect(container).toBeInTheDocument();
    });

    it('renders title before description, and both before the position editor (tabs / FEN)', () => {
      const { container } = render(<CreatePuzzlePositionForm />);

      const title = screen.getByLabelText(/titleLabel/);
      const description = screen.getByLabelText(/descriptionLabel/);
      const tablist = container.querySelector('[role="tablist"]') as HTMLElement | null;
      expect(tablist).not.toBeNull();

      const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;
      expect(title.compareDocumentPosition(description) & FOLLOWING).toBe(FOLLOWING);
      expect(description.compareDocumentPosition(tablist!) & FOLLOWING).toBe(FOLLOWING);
    });
  });

  describe('Clear Board confirmation modal', () => {
    it('clicking Clear Board opens the confirmation modal', () => {
      render(<CreatePuzzlePositionForm />);

      expect(
        screen.queryByRole('dialog', { name: 'clearBoardConfirmTitle' })
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'clearBoard' }));

      expect(screen.getByRole('dialog', { name: 'clearBoardConfirmTitle' })).toBeInTheDocument();
    });

    it('Confirm resets the board to the empty-board FEN', () => {
      render(<CreatePuzzlePositionForm />);

      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: VALID_FEN } });

      fireEvent.click(screen.getByRole('tab', { name: 'tabBoard' }));
      fireEvent.click(screen.getByRole('button', { name: 'clearBoard' }));
      fireEvent.click(screen.getByRole('button', { name: 'clearBoardConfirmConfirm' }));

      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      expect(screen.getByLabelText('fenLabel')).toHaveValue('8/8/8/8/8/8/8/8 w - - 0 1');
    });
  });

  describe('default title (buildDefaultTitle)', () => {
    beforeAll(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-25T12:00:00'));
    });

    afterAll(() => {
      vi.useRealTimers();
    });

    it('starts with an empty title when displayName is undefined', () => {
      render(<CreatePuzzlePositionForm />);
      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('');
    });

    it('seeds the title with "Puzzle YYYY-MM-DD - <displayName>" for a simple name', () => {
      render(<CreatePuzzlePositionForm displayName="alice" />);
      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('Puzzle 2026-04-25 - alice');
    });
  });

  describe('forkSeed', () => {
    it('prefills title, description, and position from the fork seed', () => {
      render(<CreatePuzzlePositionForm displayName="alice" forkSeed={makeForkSeed()} />);

      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('Source Puzzle');
      expect(screen.getByLabelText(/descriptionLabel/)).toHaveValue('Source description');
    });

    // The "forked from …" line is page-level, rendered into PageLayout's
    // `headerNote` by the create-page factory so it sits under the H1 exactly
    // as it does on the detail page. The form must not restate it — see
    // `_lib/fork-provenance.test.ts` for the label/link rules.
    it('does not restate the fork inside the form', () => {
      render(<CreatePuzzlePositionForm forkSeed={makeForkSeed()} />);

      expect(screen.queryByText('forkedFrom')).not.toBeInTheDocument();
      expect(screen.queryByText('createdFrom')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Source Puzzle' })).not.toBeInTheDocument();
    });

    it('carries forkedFromId through to the draft on Continue', () => {
      render(<CreatePuzzlePositionForm forkSeed={makeForkSeed()} />);

      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));

      const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
      expect(parsed.forkedFromId).toBe(FORK_SOURCE_ID);
      expect(parsed.fen).toBe(VALID_FEN);
      expect(parsed.moves).toEqual(['Nf3']);
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
    });

    it('skips draft hydration so a leftover unrelated draft does not overwrite the fork seed', () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Unrelated Draft' }))
      );

      render(<CreatePuzzlePositionForm forkSeed={makeForkSeed()} />);

      expect(screen.getByLabelText(/titleLabel/)).toHaveValue('Source Puzzle');
      expect(screen.queryByText('draftRestoredBanner')).not.toBeInTheDocument();
    });
  });

  describe('injectedFen (create from a game position)', () => {
    it('seeds the board position and carries the injected solution through to the draft', () => {
      render(<CreatePuzzlePositionForm injectedFen={VALID_FEN} injectedSolution={['e4']} />);

      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'From game' } });
      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));

      const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
      expect(parsed.fen).toBe(VALID_FEN);
      expect(parsed.moves).toEqual(['e4']);
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
    });
  });

  // The dirty-check compares each field against the value it was *seeded*
  // with. A seeded form that reads as dirty on mount would raise the
  // unsaved-changes dialog on the first navigation away from a form the
  // user never touched.
  describe('unsaved-changes guard', () => {
    const THEME: ThemeOption = {
      id: 'theme-1',
      slug: 'fork',
      label: 'Fork',
      category: 'tactic',
      previewFen: null,
      definition: null,
      reading: null,
      positions: [],
    };
    const CHUNK: ChunkOption = {
      id: 'chunk-1',
      slug: 'ladder-mate',
      label: 'Ladder mate',
      representativeFen: VALID_FEN,
      description: null,
      status: 'published',
    };

    it('is disabled on an untouched blank form', () => {
      render(<CreatePuzzlePositionForm displayName="alice" />);
      expect(guardEnabled()).toBe(false);
    });

    it('is disabled on an untouched fork-seeded form', () => {
      render(<CreatePuzzlePositionForm displayName="alice" forkSeed={makeForkSeed()} />);
      expect(guardEnabled()).toBe(false);
    });

    it('is disabled on an untouched fork whose seed carries tags', () => {
      render(
        <CreatePuzzlePositionForm
          displayName="alice"
          availableThemes={[THEME]}
          availableChunks={[CHUNK]}
          forkSeed={{ ...makeForkSeed(), themeIds: [THEME.id], chunkIds: [CHUNK.id] }}
        />
      );
      expect(guardEnabled()).toBe(false);
    });

    it('is disabled on an untouched injected position + solution', () => {
      render(<CreatePuzzlePositionForm injectedFen={VALID_FEN} injectedSolution={['e4']} />);
      expect(guardEnabled()).toBe(false);
    });

    it('is disabled on an untouched form seeded with an injected chunk', () => {
      render(<CreatePuzzlePositionForm availableChunks={[CHUNK]} injectedChunkIds={[CHUNK.id]} />);
      expect(guardEnabled()).toBe(false);
    });

    it('turns on once the user edits a fork-seeded field', () => {
      render(<CreatePuzzlePositionForm displayName="alice" forkSeed={makeForkSeed()} />);
      expect(guardEnabled()).toBe(false);

      fireEvent.change(screen.getByLabelText(/descriptionLabel/), {
        target: { value: 'My own take' },
      });
      expect(guardEnabled()).toBe(true);
    });

    it('turns on when the fork-seeded position is replaced', () => {
      render(<CreatePuzzlePositionForm displayName="alice" forkSeed={makeForkSeed()} />);

      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: OTHER_VALID_FEN } });
      expect(guardEnabled()).toBe(true);
    });

    it('turns on when the user types into a blank form', () => {
      render(<CreatePuzzlePositionForm displayName="alice" />);

      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'Mate in 1' } });
      expect(guardEnabled()).toBe(true);
    });

    it('stays off when disableUnsavedGuard is set, even after an edit', () => {
      render(<CreatePuzzlePositionForm disableUnsavedGuard forkSeed={makeForkSeed()} />);

      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'edited' } });
      expect(guardEnabled()).toBe(false);
    });
  });
  describe('a saved draft (?draft=)', () => {
    it("carries the draft's solution to the solution step with the draft link", async () => {
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      expect((screen.getByLabelText(/titleLabel/) as HTMLInputElement).value).toBe('Server title');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      });

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new/solution?draft=${DRAFT_ID}`)
      );
      expect(readSlot()).toMatchObject({
        title: 'Server title',
        moves: ['Nf3'],
        notes: ['develop'],
        draftId: DRAFT_ID,
        draftRevision: 3,
      });
      // Nothing changed, so moving on needed no save.
      expect(savePositionDraft).not.toHaveBeenCalled();
    });

    it('saves an edited draft before moving on and hands the new revision over', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'Edited title' } });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      });

      await waitFor(() => expect(mockPush).toHaveBeenCalled());
      expect(savePositionDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          id: DRAFT_ID,
          baseRevision: 3,
          payload: expect.objectContaining({
            title: 'Edited title',
            solution: [{ san: 'Nf3', note: 'develop' }],
          }),
        })
      );
      // The save went out before the step was left.
      expect(vi.mocked(savePositionDraft).mock.invocationCallOrder[0]).toBeLessThan(
        mockPush.mock.invocationCallOrder[0]!
      );
      expect(readSlot()).toMatchObject({ title: 'Edited title', draftRevision: 4 });
    });

    it('stays on the step when the save did not reach the server, and says so', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'Edited title' } });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      });

      await waitFor(() => expect(savePositionDraft).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('statusError'));
      expect(mockPush).not.toHaveBeenCalled();
      expect(readSlot()).toBeNull();
      expect(screen.getByRole('button', { name: 'continueToSolution' })).toBeEnabled();
    });

    it('saves the cleared solution when the author confirms dropping it for a new position', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: OTHER_VALID_FEN } });

      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'positionChangedConfirmConfirm' }));
      });

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new/solution?draft=${DRAFT_ID}`)
      );
      expect(savePositionDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({ fen: OTHER_VALID_FEN, solution: [] }),
        })
      );
      expect(readSlot()).toMatchObject({ fen: OTHER_VALID_FEN, moves: [], notes: [] });
    });

    it('can save the content as a new draft after the opened one was deleted', async () => {
      const newId = '33333333-3333-4333-8333-333333333333';
      vi.mocked(deletePositionDraft).mockResolvedValue({ success: true } as never);
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: newId,
        revision: 1,
      } as never);
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});

      fireEvent.click(screen.getByRole('button', { name: 'deleteDraft' }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'deleteConfirm' }));
      });
      await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/practice/puzzle/new'));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'saveDraft' }));
      });
      await waitFor(() =>
        expect(mockReplace).toHaveBeenLastCalledWith(`/practice/puzzle/new?draft=${newId}`)
      );
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
    });

    // The server hands over the draft without a deleted tag while its row still
    // has it, and refuses to publish that row (`draftTagsChanged`).
    it('saves a draft whose deleted tags were taken off, so that it can be published unedited', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      render(
        <CreatePuzzlePositionForm
          draftSeed={makeSeed({
            references: { droppedThemeIds: ['gone'], droppedChunkIds: [], forkSource: 'none' },
          })}
        />
      );
      await act(async () => {});

      expect(savePositionDraft).toHaveBeenCalledTimes(1);
      expect(savePositionDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          id: DRAFT_ID,
          baseRevision: 3,
          payload: expect.objectContaining({ themeIds: [] }),
        })
      );

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      });
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new/solution?draft=${DRAFT_ID}`)
      );
      expect(readSlot()).toMatchObject({ draftId: DRAFT_ID, draftRevision: 4 });
    });

    it('blocks moving on when the fork source is unavailable and says why', async () => {
      render(
        <CreatePuzzlePositionForm
          draftSeed={makeSeed({
            payload: makePayload({ forkedFromId: FORK_SOURCE_ID }),
            references: { droppedThemeIds: [], droppedChunkIds: [], forkSource: 'unavailable' },
          })}
        />
      );
      await act(async () => {});

      const continueButton = screen.getByRole('button', { name: 'continueToSolution' });
      expect(continueButton).toBeDisabled();
      expect(screen.getAllByText('forkSourceUnavailable').length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: 'deleteDraft' })).toBeInTheDocument();
    });

    it('keeps ?draft= when stripping ?resumed=1', () => {
      mockSearchParamsGet.mockImplementation((key: string) =>
        key === 'resumed' ? '1' : key === 'draft' ? DRAFT_ID : null
      );
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      expect(mockReplace).toHaveBeenCalledWith(`/practice/puzzle/new?draft=${DRAFT_ID}`);
    });

    it('hides the restored-slot banner once the work becomes a saved draft', async () => {
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      } as never);
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm />);
      expect(screen.getByText('draftRestoredBanner')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'saveDraft' }));
      });

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith(`/practice/puzzle/new?draft=${DRAFT_ID}`)
      );
      expect(screen.queryByText('draftRestoredBanner')).not.toBeInTheDocument();
      expect(readSlot()).toMatchObject({ draftId: DRAFT_ID, draftRevision: 1, moves: ['Nf3'] });
    });

    it('does not restore a slot that names a draft into a form opened without ?draft=', () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Slot title', draftId: DRAFT_ID, draftRevision: 3 }))
      );
      render(<CreatePuzzlePositionForm displayName="Alice" />);
      expect((screen.getByLabelText(/titleLabel/) as HTMLInputElement).value).not.toBe(
        'Slot title'
      );
    });
  });

  describe('field limits', () => {
    it('cuts the title at the stored limit', () => {
      render(<CreatePuzzlePositionForm />);
      fireEvent.change(screen.getByLabelText(/titleLabel/), { target: { value: 'x'.repeat(300) } });
      expect((screen.getByLabelText(/titleLabel/) as HTMLInputElement).value).toHaveLength(255);
    });
  });
});
