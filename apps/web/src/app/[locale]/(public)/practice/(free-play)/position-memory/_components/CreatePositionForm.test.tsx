import type { ReactNode } from 'react';

import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { PositionDraftSeed } from '@/lib/position-drafts/load-for-page';
import type { ThemeOption } from '@/lib/themes/types';

import { createPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft';
import { savePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft';
import {
  forgetServerCopies,
  rememberServerCopy,
  trackLeavingSave,
} from '@/app/[locale]/(public)/practice/(free-play)/_lib/leaving-saves';

import { DRAFT_STORAGE_KEY, type PositionMemoryDraftV1 } from '../_lib/draft-storage';
import { CreatePositionForm } from './CreatePositionForm';

const { mockPush, mockReplace } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
}));
vi.mock('@/i18n/routing', () => {
  const router = { push: mockPush, replace: mockReplace };
  return {
    useRouter: () => router,
    Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
      <a href={href} {...rest}>
        {children}
      </a>
    ),
  };
});

vi.mock('@/i18n/use-safe-translations');
vi.mock('@/app/[locale]/_contexts/GamePreferencesContext');
vi.mock('@/app/[locale]/(public)/practice/(free-play)/_components/EditableChessBoard');
vi.mock('@/app/[locale]/_components/ConfirmationModal');
vi.mock('@/app/[locale]/_components/Modal', () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));
vi.mock('@/app/_components');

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
const OTHER_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const THIRD_FEN = '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1';
const DRAFT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_DRAFT_ID = '33333333-3333-4333-8333-333333333333';
const FORK_SOURCE_ID = '11111111-1111-4111-8111-111111111111';

const LIVE_THEME: ThemeOption = {
  id: 'live',
  slug: 'pin',
  label: 'Pin',
  category: 'tactics',
  previewFen: null,
  definition: null,
  reading: null,
  positions: [],
};

function makePayload(overrides: Partial<PositionDraftPayload> = {}): PositionDraftPayload {
  return {
    version: 1,
    fen: VALID_FEN,
    title: 'Server title',
    description: 'Server description',
    themeIds: [],
    chunkIds: [],
    forkedFromId: null,
    solution: [],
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

function writeSlot(overrides: Partial<PositionMemoryDraftV1> = {}) {
  const slot: PositionMemoryDraftV1 = {
    version: 1,
    fen: VALID_FEN,
    title: 'Slot title',
    description: 'Slot description',
    activeTab: 'board',
    flipped: false,
    ...overrides,
  };
  sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(slot));
}

function readSlot(): PositionMemoryDraftV1 | null {
  const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
  return raw === null ? null : (JSON.parse(raw) as PositionMemoryDraftV1);
}

function fenInput(): HTMLInputElement {
  fireEvent.click(screen.getByRole('tab', { name: 'tabFen' }));
  return screen.getByLabelText('fenLabel') as HTMLInputElement;
}

function enterFen(fen: string) {
  fireEvent.change(fenInput(), { target: { value: fen } });
}

/** Keeps the draft from opening, as a save still on its way from the page before does. */
function holdOpening() {
  let sent!: () => void;
  trackLeavingSave('memory', DRAFT_ID, new Promise<void>((resolve) => (sent = resolve)));
  onTestFinished(() => sent());
  return () => act(async () => sent());
}

async function pressContinue() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'continueToDetails' }));
  });
}

beforeEach(() => {
  mockPush.mockReset();
  mockReplace.mockReset();
  mockNavigationGuard.mockClear();
  // By default the work stays without a draft, carried by the slot alone.
  vi.mocked(createPositionDraft).mockReset().mockResolvedValue({ error: 'draftLimitReached' });
  vi.mocked(savePositionDraft).mockReset();
  forgetServerCopies();
  sessionStorage.clear();
  localStorage.clear();
});

describe('CreatePositionForm', () => {
  describe('restoring the hand-off slot', () => {
    it('restores a slot that names no draft when the page has no ?draft=', () => {
      writeSlot({ fen: OTHER_FEN });
      render(<CreatePositionForm />);
      expect(fenInput().value).toBe(OTHER_FEN);
    });

    it('does not restore a slot that names a draft when the page has no ?draft=', () => {
      writeSlot({ fen: OTHER_FEN, draftId: DRAFT_ID, draftRevision: 3 });
      render(<CreatePositionForm displayName="Alice" />);
      expect(fenInput().value).not.toBe(OTHER_FEN);
    });

    // They are entered on the details step and come back here with "Back".
    it('carries the title, description and tags of the slot through', async () => {
      writeSlot({ themeIds: ['live'] });
      render(<CreatePositionForm availableThemes={[LIVE_THEME]} />);
      enterFen(OTHER_FEN);

      await pressContinue();

      expect(readSlot()).toMatchObject({
        fen: OTHER_FEN,
        title: 'Slot title',
        description: 'Slot description',
        themeIds: ['live'],
      });
    });

    it('saves an edit that arrives with the opened draft, before that is on screen', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      render(<CreatePositionForm draftSeed={makeSeed()} />);
      const input = fenInput();
      // Outside `act`: the draft opens, and React has not rendered it yet.
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
      for (let i = 0; i < 20; i++) await Promise.resolve();
      vi.unstubAllGlobals();
      fireEvent.change(input, { target: { value: OTHER_FEN } });
      await pressContinue();

      expect(savePositionDraft).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          baseRevision: 3,
          payload: expect.objectContaining({ fen: OTHER_FEN }),
        })
      );
    });

    it('keeps an edit made while the draft is still opening, and what a newer copy changed', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 5 } as never);
      rememberServerCopy(DRAFT_ID, {
        revision: 4,
        payload: makePayload({ title: 'Newer title' }),
      });
      const opening = holdOpening();
      render(<CreatePositionForm draftSeed={makeSeed()} />);
      enterFen(OTHER_FEN);
      expect(screen.getByRole('button', { name: 'continueToDetails' })).toBeDisabled();
      await opening();

      expect(savePositionDraft).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          baseRevision: 4,
          payload: expect.objectContaining({ fen: OTHER_FEN, title: 'Newer title' }),
        })
      );
      expect(fenInput()).toHaveValue(OTHER_FEN);
      expect(screen.getByRole('button', { name: 'continueToDetails' })).toBeEnabled();
    });

    it('restores the slot that names the opened draft and saves it on top of its revision', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      writeSlot({ draftId: DRAFT_ID, draftRevision: 3 });

      render(<CreatePositionForm draftSeed={makeSeed()} />);

      await waitFor(() =>
        expect(savePositionDraft).toHaveBeenCalledWith(
          expect.objectContaining({
            id: DRAFT_ID,
            baseRevision: 3,
            payload: expect.objectContaining({ title: 'Slot title' }),
          })
        )
      );
    });

    it('opens the server copy when the slot names another draft', async () => {
      writeSlot({ fen: OTHER_FEN, draftId: OTHER_DRAFT_ID, draftRevision: 1 });

      render(<CreatePositionForm draftSeed={makeSeed()} />);

      expect(fenInput().value).toBe(VALID_FEN);
      // Settle the opening (it reads the device's pending copy first).
      await act(async () => {});
      expect(fenInput().value).toBe(VALID_FEN);
      expect(savePositionDraft).not.toHaveBeenCalled();
      await pressContinue();
      expect(readSlot()?.title).toBe('Server title');
    });
  });

  describe('reference report of the opened draft', () => {
    it('says that tags which no longer exist were removed', () => {
      render(
        <CreatePositionForm
          draftSeed={makeSeed({
            references: { droppedThemeIds: ['gone'], droppedChunkIds: [], forkSource: 'none' },
          })}
        />
      );
      expect(screen.getByText('droppedTags')).toBeInTheDocument();
    });

    it('does not bring a removed tag back from the copy this device holds', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      writeSlot({ themeIds: ['gone', 'live'], draftId: DRAFT_ID, draftRevision: 3 });

      render(
        <CreatePositionForm
          availableThemes={[LIVE_THEME]}
          draftSeed={makeSeed({
            payload: makePayload({ themeIds: ['live'] }),
            references: { droppedThemeIds: ['gone'], droppedChunkIds: [], forkSource: 'none' },
          })}
        />
      );

      await waitFor(() => expect(savePositionDraft).toHaveBeenCalledTimes(1));
      expect(vi.mocked(savePositionDraft).mock.calls[0]![0].payload).toMatchObject({
        title: 'Slot title',
        themeIds: ['live'],
      });
    });

    it('blocks moving on with a draft whose fork source is unavailable and says why, while deleting stays available', async () => {
      render(
        <CreatePositionForm
          draftSeed={makeSeed({
            payload: makePayload({ forkedFromId: FORK_SOURCE_ID }),
            references: { droppedThemeIds: [], droppedChunkIds: [], forkSource: 'unavailable' },
          })}
        />
      );
      await act(async () => {});

      const continueButton = screen.getByRole('button', { name: 'continueToDetails' });
      expect(continueButton).toBeDisabled();
      // Once in the notice above the form and once next to the disabled button.
      expect(screen.getAllByText('forkSourceUnavailable').length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: 'deleteDraft' })).toBeInTheDocument();
      // There is deliberately no way to drop the fork and publish as an original.
      expect(screen.queryByRole('button', { name: /fork/i })).not.toBeInTheDocument();

      fireEvent.click(continueButton);
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe('moving to the details', () => {
    it('writes the draft link into the slot and carries ?draft= to the details step', async () => {
      render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});

      await pressContinue();

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          `/practice/position-memory/new/details?draft=${DRAFT_ID}`
        )
      );
      expect(readSlot()).toMatchObject({
        title: 'Server title',
        draftId: DRAFT_ID,
        draftRevision: 3,
      });
    });

    it('saves an edited draft first and moves on with the revision the server took', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      enterFen(OTHER_FEN);

      await pressContinue();

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          `/practice/position-memory/new/details?draft=${DRAFT_ID}`
        )
      );
      expect(savePositionDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          id: DRAFT_ID,
          baseRevision: 3,
          payload: expect.objectContaining({ fen: OTHER_FEN, title: 'Server title' }),
        })
      );
      expect(readSlot()).toMatchObject({ fen: OTHER_FEN, draftRevision: 4 });
    });

    it('stays on the step when the draft could not be saved, so an older revision cannot be published', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      enterFen(OTHER_FEN);

      await pressContinue();

      await waitFor(() => expect(savePositionDraft).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('statusError'));
      expect(screen.getByText('statusPendingLocal')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
      expect(readSlot()).toBeNull();
      expect(screen.getByRole('button', { name: 'continueToDetails' })).toBeEnabled();
    });

    it('asks for no title, description or tags, which the details step does', async () => {
      render(<CreatePositionForm />);
      expect(screen.queryByLabelText(/titleLabel/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/descriptionLabel/)).not.toBeInTheDocument();
      expect(screen.queryByText('section')).not.toBeInTheDocument();
    });

    it('names a missing position and stays', async () => {
      render(<CreatePositionForm />);
      await pressContinue();
      expect(screen.getByRole('alert')).toHaveTextContent('fenRequired');
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('moves on without a draft when the server refuses to start one', async () => {
      render(<CreatePositionForm />);
      enterFen(VALID_FEN);

      await pressContinue();

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith('/practice/position-memory/new/details')
      );
      const slot = readSlot();
      expect(slot?.fen).toBe(VALID_FEN);
      expect(slot).not.toHaveProperty('draftId');
    });
  });

  describe('the hand-off slot after a save', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    /** A slot as a "Continue" leaves it: the server's content at revision 3. */
    function writeContinuedSlot() {
      writeSlot({
        title: 'Server title',
        description: 'Server description',
        themeIds: [],
        chunkIds: [],
        draftId: DRAFT_ID,
        draftRevision: 3,
      });
    }

    async function autosave() {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
    }

    it('holds the saved content together with the revision the server returned', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      writeContinuedSlot();
      render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      enterFen(OTHER_FEN);

      await autosave();

      await waitFor(() => expect(readSlot()?.draftRevision).toBe(4));
      const sent = vi.mocked(savePositionDraft).mock.calls[0]?.[0];
      expect(sent?.payload).toMatchObject({ fen: OTHER_FEN });
      expect(readSlot()).toMatchObject({
        draftId: DRAFT_ID,
        draftRevision: 4,
        title: sent?.payload.title,
        description: sent?.payload.description,
        fen: sent?.payload.fen,
        themeIds: sent?.payload.themeIds,
        chunkIds: sent?.payload.chunkIds,
      });
    });

    it('never pairs the content a "Back to edit" left with a newer revision, so a reload does not overwrite the newer save', async () => {
      // Back from the details (slot: revision 3), edit, autosave → revision 4.
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      writeContinuedSlot();
      const first = render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      enterFen(OTHER_FEN);
      await autosave();
      await waitFor(() => expect(readSlot()?.draftRevision).toBe(4));
      expect(readSlot()?.fen).toBe(OTHER_FEN);
      first.unmount();

      // Reload: the server holds the edit at revision 4.
      vi.mocked(savePositionDraft).mockClear();
      render(
        <CreatePositionForm
          draftSeed={makeSeed({ revision: 4, payload: makePayload({ fen: OTHER_FEN }) })}
        />
      );
      await act(async () => {});

      expect(fenInput().value).toBe(OTHER_FEN);
      expect(savePositionDraft).not.toHaveBeenCalled();
    });

    it('pairs the revision with the edit made while its save was in flight, which is newer than what was sent', async () => {
      let resolveSave: (value: unknown) => void = () => {};
      vi.mocked(savePositionDraft).mockImplementationOnce(
        () => new Promise((resolve) => (resolveSave = resolve)) as never
      );
      writeContinuedSlot();
      render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      enterFen(OTHER_FEN);
      await autosave();
      await waitFor(() => expect(savePositionDraft).toHaveBeenCalledTimes(1));

      enterFen(THIRD_FEN);
      await act(async () => {
        resolveSave({ success: true, revision: 4 });
      });

      await waitFor(() => expect(readSlot()?.draftRevision).toBe(4));
      expect(readSlot()?.fen).toBe(THIRD_FEN);
    });
  });

  describe('becoming a draft by itself', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function pass(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    it('does not happen to a form that is opened and left', async () => {
      const { unmount } = render(<CreatePositionForm displayName="Alice" />);
      await pass(60_000);
      unmount();
      expect(createPositionDraft).not.toHaveBeenCalled();
    });

    it('happens after a change, and puts the id in the URL', async () => {
      render(<CreatePositionForm displayName="Alice" />);
      await pass(0);
      enterFen(VALID_FEN);
      await pass(5_000);

      expect(createPositionDraft).toHaveBeenCalledTimes(1);
      expect(mockReplace).toHaveBeenCalledWith(`/practice/position-memory/new?draft=${DRAFT_ID}`);
    });

    it('happens on moving on before the wait is over, and the details get the draft', async () => {
      render(<CreatePositionForm displayName="Alice" />);
      await pass(0);
      enterFen(VALID_FEN);
      await pressContinue();

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          `/practice/position-memory/new/details?draft=${DRAFT_ID}`
        )
      );
      expect(readSlot()).toMatchObject({ fen: VALID_FEN, draftId: DRAFT_ID, draftRevision: 1 });
    });

    it('never happens for a guest, who sees no draft bar', async () => {
      render(<CreatePositionForm disableUnsavedGuard />);
      await pass(0);
      enterFen(VALID_FEN);
      await pass(60_000);
      expect(createPositionDraft).not.toHaveBeenCalled();
      expect(screen.queryByRole('link', { name: 'listLink' })).not.toBeInTheDocument();
    });
  });

  describe("coming back with the browser's back button", () => {
    // The router's cache brings the page back with the draft as it was first rendered.
    it('shows what was saved since, not the version the page was rendered with', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 } as never);
      const first = render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});
      enterFen(OTHER_FEN);
      first.unmount();

      render(<CreatePositionForm draftSeed={makeSeed()} />);
      await act(async () => {});

      expect(fenInput().value).toBe(OTHER_FEN);
      expect(savePositionDraft).toHaveBeenCalledTimes(1);
    });
  });
});
