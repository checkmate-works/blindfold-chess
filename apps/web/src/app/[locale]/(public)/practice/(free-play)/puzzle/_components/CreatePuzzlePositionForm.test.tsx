import type { ReactNode } from 'react';

import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';

import type { ChunkOption } from '@/lib/chunks/types';
import type { PositionDraftSeed } from '@/lib/position-drafts/load-for-page';
import type { ThemeOption } from '@/lib/themes/types';

import { createPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft';
import { deletePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft';
import { savePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft';
import {
  forgetServerCopies,
  trackLeavingSave,
} from '@/app/[locale]/(public)/practice/(free-play)/_lib/leaving-saves';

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
vi.mock('@/app/[locale]/_contexts/GamePreferencesContext');

vi.mock('@/app/[locale]/(public)/practice/(free-play)/_components/EditableChessBoard');

// Spied so the unsaved-changes tests can read the `enabled` flag the form
// passes it — the dialog itself is stubbed out below, so this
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

/** The `enabled` flag from the most recent render — i.e. whether leaving asks. */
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
  // By default the work stays without a draft, carried by the slot alone.
  vi.mocked(createPositionDraft).mockReset().mockResolvedValue({ error: 'draftLimitReached' });
  vi.mocked(savePositionDraft).mockReset();
  forgetServerCopies();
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

/** Keeps the draft from opening, as a save still on its way from the page before does. */
function holdOpening() {
  let sent!: () => void;
  trackLeavingSave('puzzle', DRAFT_ID, new Promise<void>((resolve) => (sent = resolve)));
  onTestFinished(() => sent());
  return () => act(async () => sent());
}

function enterFen(fen: string) {
  fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
  fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: fen } });
}

/**
 * The slot as Continue leaves it for the next step. The title, description
 * and tags are not on this screen, so this is where they can be seen.
 */
async function slotAfterContinue(): Promise<PuzzleDraftV1> {
  await pressContinue();
  return readSlot()!;
}

async function pressContinue() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
  });
}

describe('CreatePuzzlePositionForm', () => {
  describe('Continue flow', () => {
    it('writes a draft to sessionStorage and pushes to /new/solution', async () => {
      render(<CreatePuzzlePositionForm />);

      enterFen(VALID_FEN);

      await pressContinue();

      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw!);
      expect(parsed).toMatchObject({ version: 1, fen: VALID_FEN, title: '', moves: [] });

      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
    });

    it('stays clickable while incomplete and names the missing requirement', async () => {
      // A disabled Continue would be silent about WHICH requirement is
      // unmet, so the button stays live and the gate reports per control.
      render(<CreatePuzzlePositionForm />);
      const continueButton = screen.getByRole('button', { name: 'continueToSolution' });
      expect(continueButton).not.toBeDisabled();

      await pressContinue();
      expect(screen.getByRole('alert')).toHaveTextContent('positionInvalid');

      enterFen(VALID_FEN);
      await pressContinue();
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
    });

    it('asks for no title, description or tags, which the details step does', () => {
      render(<CreatePuzzlePositionForm />);
      expect(screen.queryByLabelText(/titleLabel/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/descriptionLabel/)).not.toBeInTheDocument();
      expect(screen.queryByText('section')).not.toBeInTheDocument();
    });

    it('stays on the form and surfaces draftWriteFailed when sessionStorage.setItem throws', async () => {
      render(<CreatePuzzlePositionForm />);

      enterFen(VALID_FEN);

      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota exceeded');
      });
      try {
        await pressContinue();
      } finally {
        spy.mockRestore();
      }

      expect(mockPush).not.toHaveBeenCalled();
      expect(screen.getByText('draftWriteFailed')).toBeInTheDocument();
    });
  });

  describe('position-changed confirmation', () => {
    it('does not prompt when the position is unchanged from the hydrated draft', async () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm />);

      await pressContinue();

      expect(
        screen.queryByRole('dialog', { name: 'positionChangedConfirmTitle' })
      ).not.toBeInTheDocument();
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
      const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
      expect(parsed.moves).toEqual(['Nf3']);
    });

    it('prompts and, on cancel, leaves the carried-through moves untouched', async () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm />);

      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: OTHER_VALID_FEN } });
      await pressContinue();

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

    it('regression: confirming clears the carried-through moves and writes the new position', async () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm />);

      fireEvent.change(screen.getByLabelText('fenLabel'), { target: { value: OTHER_VALID_FEN } });
      await pressContinue();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'positionChangedConfirmConfirm' }));
      });

      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
      const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
      expect(parsed.fen).toBe(OTHER_VALID_FEN);
      expect(parsed.moves).toEqual([]);
      expect(parsed.notes).toEqual([]);
    });
  });

  describe('hydration from existing draft', () => {
    it('hydrates fields and shows the draft-restored banner on a cold hit', async () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Hydrated title', description: 'Hydrated desc' }))
      );

      render(<CreatePuzzlePositionForm />);

      expect(screen.getByLabelText('fenLabel')).toHaveValue(VALID_FEN);
      expect(screen.getByRole('status')).toHaveTextContent('draftRestoredBanner');
      expect(await slotAfterContinue()).toMatchObject({
        title: 'Hydrated title',
        description: 'Hydrated desc',
      });
    });

    it('suppresses the banner (but still hydrates) when ?resumed=1 and strips the param', async () => {
      mockSearchParamsGet.mockImplementation((key: string) => (key === 'resumed' ? '1' : null));
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Resumed title' }))
      );

      render(<CreatePuzzlePositionForm />);

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(mockReplace).toHaveBeenCalledWith('/practice/puzzle/new');
      expect((await slotAfterContinue()).title).toBe('Resumed title');
    });

    it('clicking Discard opens the confirmation modal, and confirming resets the form and slot', async () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Before reset' }))
      );

      render(<CreatePuzzlePositionForm />);

      fireEvent.click(screen.getByRole('button', { name: 'draftRestoredDiscard' }));
      fireEvent.click(screen.getByRole('button', { name: 'startOverConfirm' }));

      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      enterFen(VALID_FEN);
      expect(await slotAfterContinue()).toMatchObject({ title: '', description: '', moves: [] });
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

    it('starts with an empty title when displayName is undefined', async () => {
      render(<CreatePuzzlePositionForm />);
      enterFen(VALID_FEN);
      expect((await slotAfterContinue()).title).toBe('');
    });

    it('seeds the title with "Puzzle YYYY-MM-DD - <displayName>" for a simple name', async () => {
      render(<CreatePuzzlePositionForm displayName="alice" />);
      enterFen(VALID_FEN);
      expect((await slotAfterContinue()).title).toBe('Puzzle 2026-04-25 - alice');
    });
  });

  describe('forkSeed', () => {
    it('carries the title, description and position of the fork seed', async () => {
      render(<CreatePuzzlePositionForm displayName="alice" forkSeed={makeForkSeed()} />);

      expect(await slotAfterContinue()).toMatchObject({
        fen: VALID_FEN,
        title: 'Source Puzzle',
        description: 'Source description',
      });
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

    it('carries forkedFromId through to the draft on Continue', async () => {
      render(<CreatePuzzlePositionForm forkSeed={makeForkSeed()} />);

      await pressContinue();

      const parsed = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
      expect(parsed.forkedFromId).toBe(FORK_SOURCE_ID);
      expect(parsed.fen).toBe(VALID_FEN);
      expect(parsed.moves).toEqual(['Nf3']);
      expect(mockPush).toHaveBeenCalledWith('/practice/puzzle/new/solution');
    });

    it('skips draft hydration so a leftover unrelated draft does not overwrite the fork seed', async () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Unrelated Draft' }))
      );

      render(<CreatePuzzlePositionForm forkSeed={makeForkSeed()} />);

      expect(screen.queryByText('draftRestoredBanner')).not.toBeInTheDocument();
      expect((await slotAfterContinue()).title).toBe('Source Puzzle');
    });
  });

  describe('injectedFen (create from a game position)', () => {
    it('seeds the board position and carries the injected solution through to the draft', async () => {
      render(<CreatePuzzlePositionForm injectedFen={VALID_FEN} injectedSolution={['e4']} />);

      await pressContinue();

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

    it('carries an injected chunk to the next step', async () => {
      render(<CreatePuzzlePositionForm availableChunks={[CHUNK]} injectedChunkIds={[CHUNK.id]} />);
      enterFen(VALID_FEN);
      expect((await slotAfterContinue()).chunkIds).toEqual([CHUNK.id]);
    });

    it('stays off while a change only waits to be saved', async () => {
      render(<CreatePuzzlePositionForm displayName="alice" forkSeed={makeForkSeed()} />);
      await act(async () => {});
      enterFen(OTHER_VALID_FEN);
      expect(guardEnabled()).toBe(false);
    });

    it('turns on once the server has refused the draft', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        render(<CreatePuzzlePositionForm displayName="alice" />);
        await act(async () => {});
        enterFen(VALID_FEN);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(5_000);
        });
        expect(screen.getByText(/limitReached/)).toBeInTheDocument();
        expect(guardEnabled()).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('stays off when disableUnsavedGuard is set, even after an edit', () => {
      render(<CreatePuzzlePositionForm disableUnsavedGuard forkSeed={makeForkSeed()} />);

      enterFen(OTHER_VALID_FEN);
      expect(guardEnabled()).toBe(false);
    });
  });

  describe('becoming a draft by itself', () => {
    const CREATED = { success: true, id: DRAFT_ID, revision: 1 } as const;

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(createPositionDraft).mockResolvedValue(CREATED);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function pass(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    it.each([
      ['a blank form', {}],
      ['a fork', { forkSeed: makeForkSeed() }],
      ['a position from a game', { injectedFen: VALID_FEN, injectedSolution: ['e4'] }],
    ])('does not happen to %s that is opened and left', async (_label, props) => {
      const { unmount } = render(<CreatePuzzlePositionForm displayName="alice" {...props} />);
      await pass(60_000);
      unmount();
      expect(createPositionDraft).not.toHaveBeenCalled();
    });

    it('does not happen to a restored slot until it is changed', async () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm displayName="alice" />);
      await pass(60_000);
      expect(createPositionDraft).not.toHaveBeenCalled();

      enterFen(OTHER_VALID_FEN);
      await pass(5_000);
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
    });

    it('does not happen to the blank form that "start over" leaves', async () => {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
      render(<CreatePuzzlePositionForm displayName="alice" />);
      await pass(0);
      fireEvent.click(screen.getByRole('button', { name: 'draftRestoredDiscard' }));
      fireEvent.click(screen.getByRole('button', { name: 'startOverConfirm' }));
      await pass(60_000);
      expect(createPositionDraft).not.toHaveBeenCalled();
    });

    it('happens after a change, and names the draft in the URL', async () => {
      render(<CreatePuzzlePositionForm displayName="alice" />);
      await pass(0);
      enterFen(VALID_FEN);
      await pass(5_000);

      expect(createPositionDraft).toHaveBeenCalledWith({
        id: expect.any(String),
        kind: 'puzzle',
        payload: expect.objectContaining({ fen: VALID_FEN }),
      });
      expect(mockReplace).toHaveBeenCalledWith(`/practice/puzzle/new?draft=${DRAFT_ID}`);
      expect(screen.getByLabelText('fenLabel')).toHaveValue(VALID_FEN);
    });

    it('happens on moving on before the wait is over, and the next step gets the draft', async () => {
      render(<CreatePuzzlePositionForm displayName="alice" />);
      await pass(0);
      enterFen(VALID_FEN);
      await pressContinue();

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(`/practice/puzzle/new/solution?draft=${DRAFT_ID}`)
      );
      expect(readSlot()).toMatchObject({ fen: VALID_FEN, draftId: DRAFT_ID, draftRevision: 1 });
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
    });

    it('does not pull the author back when they left before it was done', async () => {
      const { unmount } = render(<CreatePuzzlePositionForm displayName="alice" />);
      await pass(0);
      enterFen(VALID_FEN);
      unmount();
      await pass(0);
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
      expect(mockReplace).not.toHaveBeenCalled();
    });
  });

  describe('a saved draft (?draft=)', () => {
    it('keeps an edit made while the draft is still opening, along with the solution', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      const opening = holdOpening();
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      enterFen(OTHER_VALID_FEN);
      expect(screen.getByRole('button', { name: 'continueToSolution' })).toBeDisabled();
      await opening();

      expect(savePositionDraft).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          baseRevision: 3,
          payload: expect.objectContaining({
            fen: OTHER_VALID_FEN,
            solution: [{ san: 'Nf3', note: 'develop' }],
          }),
        })
      );
      // The solution belongs to the position it was written for.
      fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      expect(screen.getByRole('button', { name: 'positionChangedConfirmConfirm' })).toBeVisible();
    });

    it("carries the draft's solution to the solution step with the draft link", async () => {
      render(<CreatePuzzlePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});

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
      render(
        <CreatePuzzlePositionForm
          draftSeed={makeSeed({ payload: makePayload({ solution: [] }) })}
        />
      );
      await act(async () => {});
      enterFen(OTHER_VALID_FEN);

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'continueToSolution' }));
      });

      await waitFor(() => expect(mockPush).toHaveBeenCalled());
      expect(savePositionDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          id: DRAFT_ID,
          baseRevision: 3,
          payload: expect.objectContaining({
            fen: OTHER_VALID_FEN,
            title: 'Server title',
          }),
        })
      );
      // The save went out before the step was left.
      expect(vi.mocked(savePositionDraft).mock.invocationCallOrder[0]).toBeLessThan(
        mockPush.mock.invocationCallOrder[0]!
      );
      expect(readSlot()).toMatchObject({ fen: OTHER_VALID_FEN, draftRevision: 4 });
    });

    it('stays on the step when the save did not reach the server, and says so', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      render(
        <CreatePuzzlePositionForm
          draftSeed={makeSeed({ payload: makePayload({ solution: [] }) })}
        />
      );
      await act(async () => {});
      enterFen(OTHER_VALID_FEN);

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

    it('makes the content a new draft once it is changed after the opened one was deleted', async () => {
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

      expect(createPositionDraft).not.toHaveBeenCalled();
      enterFen(OTHER_VALID_FEN);
      await pressContinue();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'positionChangedConfirmConfirm' }));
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
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        vi.mocked(createPositionDraft).mockResolvedValue({
          success: true,
          id: DRAFT_ID,
          revision: 1,
        });
        sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(makeDraft()));
        render(<CreatePuzzlePositionForm />);
        expect(screen.getByText('draftRestoredBanner')).toBeInTheDocument();
        await act(async () => {});

        enterFen(OTHER_VALID_FEN);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(5_000);
        });

        expect(mockReplace).toHaveBeenCalledWith(`/practice/puzzle/new?draft=${DRAFT_ID}`);
        expect(screen.queryByText('draftRestoredBanner')).not.toBeInTheDocument();
        expect(readSlot()).toMatchObject({ draftId: DRAFT_ID, draftRevision: 1, moves: ['Nf3'] });
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not restore a slot that names a draft into a form opened without ?draft=', async () => {
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify(makeDraft({ title: 'Slot title', draftId: DRAFT_ID, draftRevision: 3 }))
      );
      render(<CreatePuzzlePositionForm displayName="Alice" />);
      enterFen(VALID_FEN);
      expect((await slotAfterContinue()).title).not.toBe('Slot title');
    });
  });
});
