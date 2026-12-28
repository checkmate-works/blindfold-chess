import type { ReactNode } from 'react';

import {
  readPendingPositionDraft,
  writePendingPositionDraft,
} from '@blindfold-chess/features/position-draft';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';
import type { ThemeOption } from '@/lib/themes/types';

import { createPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/createPositionDraft';
import { publishPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/publishPositionDraft';
import { savePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/savePositionDraft';
import {
  forgetServerCopies,
  rememberServerCopy,
  trackLeavingSave,
} from '@/app/[locale]/(public)/practice/(free-play)/_lib/leaving-saves';

import { createPosition } from '../_actions/createPosition';
import { DRAFT_STORAGE_KEY, type PositionMemoryDraftV1 } from '../_lib/draft-storage';
import { CreatePositionDetailsForm } from './CreatePositionDetailsForm';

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
const { mockNavigationGuard } = vi.hoisted(() => ({
  mockNavigationGuard: vi.fn((_options: { enabled: boolean }) => ({
    active: false,
    accept: () => {},
    reject: () => {},
  })),
}));
vi.mock('next-navigation-guard', () => ({ useNavigationGuard: mockNavigationGuard }));
vi.mock('@/app/_components');
vi.mock('@/app/[locale]/_components');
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
const DRAFT_ID = '22222222-2222-4222-8222-222222222222';
const DETAILS_PATH = '/practice/position-memory/new/details';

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

function openStep(search = '') {
  window.history.replaceState({}, '', `${DETAILS_PATH}${search}`);
}

const THEMES = [{ id: 'live-theme', label: 'Pin' }] as unknown as ThemeOption[];

function renderStep() {
  return render(<CreatePositionDetailsForm availableThemes={THEMES} availableChunks={[]} />);
}

function readSlot(): PositionMemoryDraftV1 | null {
  const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
  return raw === null ? null : (JSON.parse(raw) as PositionMemoryDraftV1);
}

async function titleInput(): Promise<HTMLInputElement> {
  return (await screen.findByLabelText(/titleLabel/)) as HTMLInputElement;
}

/** Press a button once it is live: a saved draft's step settles its link first. */
async function press(name: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  await act(async () => {
    fireEvent.click(button);
  });
}

/** Keeps the draft from opening, as a save still on its way from the page before does. */
function holdOpening() {
  let sent!: () => void;
  trackLeavingSave('memory', DRAFT_ID, new Promise<void>((resolve) => (sent = resolve)));
  onTestFinished(() => sent());
  return () => act(async () => sent());
}

/** The unsaved-changes guard's state as of the most recent render. */
function guardEnabled(): boolean {
  return mockNavigationGuard.mock.lastCall![0].enabled;
}

beforeEach(() => {
  mockNavigationGuard.mockClear();
  // By default the work stays without a draft, carried by the slot alone.
  vi.mocked(createPositionDraft).mockReset().mockResolvedValue({ error: 'draftLimitReached' });
  forgetServerCopies();
  vi.mocked(savePositionDraft).mockReset();
  mockPush.mockReset();
  mockReplace.mockReset();
  vi.mocked(createPosition).mockReset();
  vi.mocked(publishPositionDraft).mockReset();
  sessionStorage.clear();
  localStorage.clear();
  openStep();
});

describe('CreatePositionDetailsForm', () => {
  describe('a slot attached to a server draft', () => {
    it('publishes through the draft, not by creating from the slot', async () => {
      // The copy kept on this device is sent again on opening; when that fails,
      // it is still there at the time of publishing, and has to go then.
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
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
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

      await press('publishCta');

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
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

      await press('publishCta');

      expect(await screen.findByText('conflictTitle')).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();
    });

    it('shows a draft-specific message for a draft that is gone', async () => {
      vi.mocked(publishPositionDraft).mockResolvedValue({ error: 'notFound' });
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

      await press('publishCta');

      expect(await screen.findByText('errors.notFound')).toBeInTheDocument();
    });

    it('goes back with the same ?draft=, saving nothing when nothing changed', async () => {
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

      await press('backCta');

      expect(mockPush).toHaveBeenCalledWith(`/practice/position-memory/new?draft=${DRAFT_ID}`);
      expect(savePositionDraft).not.toHaveBeenCalled();
    });

    it('saves the edits first and publishes the revision they were saved at', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 6 } as never);
      vi.mocked(publishPositionDraft).mockResolvedValue({
        success: true,
        id: 'new-position',
        grantedRanks: [],
      } as never);
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();
      fireEvent.change(await titleInput(), { target: { value: 'Edited here' } });

      await press('publishCta');

      expect(savePositionDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          id: DRAFT_ID,
          baseRevision: 5,
          payload: expect.objectContaining({ title: 'Edited here', fen: VALID_FEN }),
        })
      );
      expect(publishPositionDraft).toHaveBeenCalledWith(
        expect.objectContaining({ baseRevision: 6 })
      );
    });

    describe('edited while the draft is still opening', () => {
      const newer = (overrides: { fen?: string; description?: string }) =>
        rememberServerCopy(DRAFT_ID, {
          revision: 6,
          payload: {
            version: 1,
            fen: VALID_FEN,
            title: 'Slot title',
            description: '',
            themeIds: [],
            chunkIds: [],
            forkedFromId: null,
            solution: [],
            ...overrides,
          },
        });
      const openAndEdit = async () => {
        const opening = holdOpening();
        writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
        openStep(`?draft=${DRAFT_ID}`);
        renderStep();
        fireEvent.change(await titleInput(), { target: { value: 'Edited here' } });
        await opening();
      };

      it('saves the edit before publishing', async () => {
        vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 6 } as never);
        vi.mocked(publishPositionDraft).mockResolvedValue({ error: 'notFound' });
        await openAndEdit();
        await press('publishCta');

        expect(savePositionDraft).toHaveBeenCalledWith(
          expect.objectContaining({
            baseRevision: 5,
            payload: expect.objectContaining({ title: 'Edited here' }),
          })
        );
        expect(publishPositionDraft).toHaveBeenCalledWith(
          expect.objectContaining({ baseRevision: 6 })
        );
      });

      it('saves an edit that arrives with the opened draft, before that is on screen', async () => {
        vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 6 } as never);
        writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
        openStep(`?draft=${DRAFT_ID}`);
        renderStep();
        const input = screen.getByLabelText(/titleLabel/);
        // Outside `act`: the draft opens, and React has not rendered it yet.
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
        for (let i = 0; i < 20; i++) await Promise.resolve();
        vi.unstubAllGlobals();
        fireEvent.change(input, { target: { value: 'Edited here' } });
        await press('backCta');

        expect(savePositionDraft).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            baseRevision: 5,
            payload: expect.objectContaining({ title: 'Edited here' }),
          })
        );
      });

      it('keeps the edit along with what a newer copy changed elsewhere', async () => {
        vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 7 } as never);
        newer({ description: 'Newer description' });
        await openAndEdit();

        expect((await titleInput()).value).toBe('Edited here');
        expect(savePositionDraft).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            baseRevision: 6,
            payload: expect.objectContaining({
              title: 'Edited here',
              description: 'Newer description',
            }),
          })
        );
      });

      it('takes the edit along to the first step when only that can open the newer copy', async () => {
        const fen = '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1';
        newer({ fen });
        await openAndEdit();

        await waitFor(() =>
          expect(mockReplace).toHaveBeenCalledWith(
            `/practice/position-memory/new?draft=${DRAFT_ID}`
          )
        );
        expect(
          await readPendingPositionDraft(localStorageAdapter, 'memory', DRAFT_ID)
        ).toMatchObject({ baseRevision: 6, payload: { title: 'Edited here', fen } });
      });
    });

    it('does not publish the older revision when the edits could not be saved', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();
      fireEvent.change(await titleInput(), { target: { value: 'Edited here' } });

      await press('publishCta');

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('statusError'));
      expect(publishPositionDraft).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'publishCta' })).toBeEnabled();
      expect((await titleInput()).value).toBe('Edited here');
    });

    it('goes back with the edits in the slot even when they could not be saved', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();
      fireEvent.change(await titleInput(), { target: { value: 'Edited here' } });

      await press('backCta');

      expect(mockPush).toHaveBeenCalledWith(`/practice/position-memory/new?draft=${DRAFT_ID}`);
      expect(readSlot()).toMatchObject({ title: 'Edited here', draftId: DRAFT_ID });
    });

    it('shows the copy kept on this device after a failed save, and saves it', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 6 } as never);
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      await writePendingPositionDraft(localStorageAdapter, {
        v: 1,
        kind: 'memory',
        draftId: DRAFT_ID,
        baseRevision: 5,
        payload: {
          version: 1,
          fen: VALID_FEN,
          title: 'Kept on this device',
          description: '',
          themeIds: ['live-theme'],
          chunkIds: [],
          forkedFromId: null,
          solution: [],
        },
        savedAt: '2026-12-13T00:00:00.000Z',
      });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

      await waitFor(async () => expect((await titleInput()).value).toBe('Kept on this device'));
      expect(screen.getByText('Pin')).toBeInTheDocument();
      await waitFor(() =>
        expect(savePositionDraft).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: expect.objectContaining({ title: 'Kept on this device' }),
          })
        )
      );
    });

    it('leaves a device copy with another position to the first step', async () => {
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      await writePendingPositionDraft(localStorageAdapter, {
        v: 1,
        kind: 'memory',
        draftId: DRAFT_ID,
        baseRevision: 5,
        payload: {
          version: 1,
          fen: '8/8/8/8/4P3/8/8/8 w - - 0 1',
          title: 'Slot title',
          description: '',
          themeIds: [],
          chunkIds: [],
          forkedFromId: null,
          solution: [],
        },
        savedAt: '2026-12-13T00:00:00.000Z',
      });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith(`/practice/position-memory/new?draft=${DRAFT_ID}`)
      );
      expect(savePositionDraft).not.toHaveBeenCalled();
    });

    // The row still has the tag, and the server refuses to publish it so.
    it('saves a draft without its deleted tags before publishing it', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 6 } as never);
      writeSlot({
        themeIds: ['live-theme', 'deleted-theme'],
        draftId: DRAFT_ID,
        draftRevision: 5,
      });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

      await waitFor(() =>
        expect(savePositionDraft).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: expect.objectContaining({ themeIds: ['live-theme'] }),
          })
        )
      );
    });

    it('asks before leaving only when the server refused an edit', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ error: 'notFound' });
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();
      await act(async () => {});

      fireEvent.change(await titleInput(), { target: { value: 'Edited here' } });
      expect(guardEnabled()).toBe(false);
      await press('publishCta');
      expect(guardEnabled()).toBe(true);
    });
  });

  describe('a slot that does not match the URL', () => {
    it('sends a slot that names a draft back to the plain first step when the URL has no ?draft=', async () => {
      writeSlot({ draftId: DRAFT_ID, draftRevision: 5 });
      renderStep();

      await waitFor(() =>
        expect(mockReplace).toHaveBeenCalledWith('/practice/position-memory/new')
      );
      expect(screen.queryByRole('button', { name: 'publishCta' })).not.toBeInTheDocument();
    });

    it('sends the author to the draft the URL names when the slot does not belong to it', async () => {
      writeSlot();
      openStep(`?draft=${DRAFT_ID}`);
      renderStep();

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
      renderStep();

      expect(await screen.findByText('droppedTags')).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'publishCta' }));
      });

      expect(createPosition).toHaveBeenCalledWith(
        expect.objectContaining({ themeIds: ['live-theme'], chunkIds: [] })
      );
      expect(publishPositionDraft).not.toHaveBeenCalled();
    });

    it('opens with the title, description and tags the first step carried', async () => {
      writeSlot({ description: 'From a study', themeIds: ['live-theme'] });
      renderStep();

      expect((await titleInput()).value).toBe('Slot title');
      expect(screen.getByLabelText('descriptionLabel')).toHaveValue('From a study');
      expect(screen.getByText('Pin')).toBeInTheDocument();
      expect(screen.getByTestId('board')).toHaveAttribute('data-fen', VALID_FEN);
    });

    it('shows the board, then the title, the description, the tags and Publish', async () => {
      writeSlot();
      renderStep();
      const inOrder = [
        await screen.findByTestId('board'),
        await titleInput(),
        screen.getByLabelText('descriptionLabel'),
        screen.getByText('section'),
        screen.getByRole('button', { name: 'publishCta' }),
      ];
      const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;
      for (let i = 1; i < inOrder.length; i++) {
        expect(inOrder[i - 1]!.compareDocumentPosition(inOrder[i]!) & FOLLOWING).toBe(FOLLOWING);
      }
    });

    it('creates with what was entered on this step', async () => {
      vi.mocked(createPosition).mockResolvedValue({
        success: true,
        id: 'new-position',
        grantedRanks: [],
      } as never);
      writeSlot();
      renderStep();
      fireEvent.change(await titleInput(), { target: { value: 'Rook endgame' } });
      fireEvent.change(screen.getByLabelText('descriptionLabel'), {
        target: { value: 'Lucena' },
      });

      await press('publishCta');

      expect(createPosition).toHaveBeenCalledWith(
        expect.objectContaining({ fen: VALID_FEN, title: 'Rook endgame', description: 'Lucena' })
      );
      // Locked until the next page is there, so that a second press cannot
      // create the same problem again.
      expect(screen.getByRole('button', { name: 'publishCta' })).toBeDisabled();
    });

    it('refuses a blank title and puts the cursor on it', async () => {
      writeSlot({ title: '  ' });
      renderStep();

      await press('publishCta');

      expect(screen.getByRole('alert')).toHaveTextContent('titleRequired');
      expect(document.activeElement).toBe(await titleInput());
      expect(createPosition).not.toHaveBeenCalled();
    });

    it('goes back without ?draft=, keeping what was entered in the slot', async () => {
      writeSlot({ themeIds: ['live-theme'] });
      renderStep();
      fireEvent.change(await titleInput(), { target: { value: 'Half a title' } });

      await press('backCta');

      expect(mockPush).toHaveBeenCalledWith('/practice/position-memory/new');
      expect(readSlot()).toMatchObject({ title: 'Half a title', themeIds: ['live-theme'] });
    });

    it('does not ask before leaving what was not changed', async () => {
      writeSlot();
      renderStep();
      await titleInput();
      expect(guardEnabled()).toBe(false);
    });

    it('becomes a draft by itself after a change, in the slot and in the URL', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        vi.mocked(createPositionDraft).mockResolvedValue({
          success: true,
          id: DRAFT_ID,
          revision: 1,
        });
        writeSlot();
        renderStep();
        fireEvent.change(await titleInput(), { target: { value: 'Worth keeping' } });

        await act(async () => {
          await vi.advanceTimersByTimeAsync(5_000);
        });

        expect(mockReplace).toHaveBeenCalledWith(`${DETAILS_PATH}?draft=${DRAFT_ID}`);
        expect(readSlot()).toMatchObject({
          title: 'Worth keeping',
          draftId: DRAFT_ID,
          draftRevision: 1,
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('is published without starting a draft first, leaving no copy on the device', async () => {
      vi.mocked(createPosition).mockResolvedValue({
        success: true,
        id: 'new-position',
        grantedRanks: [],
      } as never);
      writeSlot();
      const { unmount } = renderStep();
      fireEvent.change(await titleInput(), { target: { value: 'Rook endgame' } });
      await press('publishCta');
      unmount();
      await act(async () => {});

      expect(createPosition).toHaveBeenCalledTimes(1);
      expect(createPositionDraft).not.toHaveBeenCalled();
      expect(localStorage.getItem('blindfold_chess_position_draft_pending_new_memory')).toBeFalsy();
    });

    it('cuts the title at the stored limit', async () => {
      writeSlot();
      renderStep();
      fireEvent.change(await titleInput(), { target: { value: 'x'.repeat(300) } });
      expect((await titleInput()).value).toHaveLength(255);
    });
  });
});
