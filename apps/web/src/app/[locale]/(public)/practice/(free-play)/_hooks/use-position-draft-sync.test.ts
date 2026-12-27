// @vitest-environment jsdom
/**
 * Server draft sync: the row is created by the first explicit save, later
 * changes are saved 5 seconds after the last one with at most one request in
 * flight, a revision conflict stops autosave until the author chooses, and
 * content the server did not take is kept in localStorage until a save
 * succeeds.
 */
import {
  POSITION_DRAFT_RETRY_MS,
  type PositionDraftPayload,
} from '@blindfold-chess/features/position-draft';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPositionDraft } from '../_actions/createPositionDraft';
import { deletePositionDraft } from '../_actions/deletePositionDraft';
import { savePositionDraft } from '../_actions/savePositionDraft';
import { DRAFT_STORAGE_KEY as PUZZLE_SLOT_KEY } from '../puzzle/_lib/draft-storage';
import {
  type PositionDraftLink,
  type UsePositionDraftSyncOptions,
  usePositionDraftSync,
} from './use-position-draft-sync';

vi.mock('../_actions/createPositionDraft', () => ({ createPositionDraft: vi.fn() }));
vi.mock('../_actions/savePositionDraft', () => ({ savePositionDraft: vi.fn() }));
vi.mock('../_actions/deletePositionDraft', () => ({ deletePositionDraft: vi.fn() }));

const DRAFT_ID = '00000000-0000-4000-8000-0000000000d1';
const FEN = '8/8/8/8/8/8/8/K6k w - - 0 1';

function payload(title: string): PositionDraftPayload {
  return {
    version: 1,
    fen: FEN,
    title,
    description: '',
    themeIds: [],
    chunkIds: [],
    forkedFromId: null,
    solution: [],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The localStorage key the pending entry of a puzzle draft lives under. */
function pendingKey(draftId: string | null): string {
  return `blindfold_chess_position_draft_pending_${draftId ?? 'new_puzzle'}`;
}

const assign = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(createPositionDraft).mockReset();
  vi.mocked(savePositionDraft).mockReset();
  vi.mocked(deletePositionDraft).mockReset();
  assign.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.stubGlobal('location', { ...window.location, pathname: '/ja/practice/puzzle/new', assign });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Props = {
  payload: PositionDraftPayload;
  link: PositionDraftLink | null;
  saveOnMount?: boolean;
};

function setup(initial: Props, overrides: Partial<UsePositionDraftSyncOptions> = {}) {
  const onLinkChange = vi.fn();
  const rendered = renderHook(
    (props: Props) =>
      usePositionDraftSync({
        kind: 'puzzle',
        enabled: true,
        firstStepPath: '/practice/puzzle/new',
        onLinkChange,
        ...props,
        ...overrides,
      }),
    { initialProps: initial }
  );
  return { ...rendered, onLinkChange };
}

async function flushMicrotasks() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function pendingEntry(draftId: string | null) {
  const raw = window.localStorage.getItem(pendingKey(draftId));
  return raw ? JSON.parse(raw) : null;
}

describe('usePositionDraftSync', () => {
  it('does not autosave before the first explicit save creates the draft', async () => {
    const { rerender, result } = setup({ payload: payload('a'), link: null });
    await flushMicrotasks();

    rerender({ payload: payload('b'), link: null });
    await advance(60_000);

    expect(createPositionDraft).not.toHaveBeenCalled();
    expect(savePositionDraft).not.toHaveBeenCalled();
    expect(result.current.isDirty).toBe(false);
  });

  it('creates the draft on save, then autosaves 5 seconds after the last change', async () => {
    vi.mocked(createPositionDraft).mockResolvedValue({ success: true, id: DRAFT_ID, revision: 1 });
    vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 2 });
    const { rerender, result, onLinkChange } = setup({ payload: payload('a'), link: null });
    await flushMicrotasks();

    let ok = false;
    await act(async () => {
      ok = await result.current.save();
    });
    expect(ok).toBe(true);
    expect(createPositionDraft).toHaveBeenCalledWith({ kind: 'puzzle', payload: payload('a') });
    expect(onLinkChange).toHaveBeenLastCalledWith({ draftId: DRAFT_ID, revision: 1 });
    expect(result.current.link).toEqual({ draftId: DRAFT_ID, revision: 1 });
    expect(result.current.isDirty).toBe(false);

    // The caller echoes the link back, as it would after writing the slot.
    rerender({ payload: payload('b'), link: { draftId: DRAFT_ID, revision: 1 } });
    expect(result.current.isDirty).toBe(true);
    await advance(4_999);
    expect(savePositionDraft).not.toHaveBeenCalled();
    await advance(1);

    expect(savePositionDraft).toHaveBeenCalledTimes(1);
    expect(savePositionDraft).toHaveBeenCalledWith({
      id: DRAFT_ID,
      baseRevision: 1,
      payload: payload('b'),
    });
    expect(result.current.status).toBe('saved');
    expect(result.current.isDirty).toBe(false);
    expect(onLinkChange).toHaveBeenLastCalledWith({ draftId: DRAFT_ID, revision: 2 });
  });

  it('opening a linked draft with no device copy saves nothing until it changes', async () => {
    const link = { draftId: DRAFT_ID, revision: 3 };
    const { result } = setup({ payload: payload('a'), link });
    await flushMicrotasks();
    await advance(10_000);

    expect(savePositionDraft).not.toHaveBeenCalled();
    expect(result.current.link).toEqual(link);
    expect(result.current.isDirty).toBe(false);
  });

  it('folds changes made during a save into one follow-up save of the latest content', async () => {
    const first = deferred<Awaited<ReturnType<typeof savePositionDraft>>>();
    vi.mocked(savePositionDraft)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ success: true, revision: 3 });
    const link = { draftId: DRAFT_ID, revision: 1 };
    const { rerender, result } = setup({ payload: payload('a'), link });
    await flushMicrotasks();

    rerender({ payload: payload('b'), link });
    await advance(5_000);
    expect(savePositionDraft).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('saving');

    rerender({ payload: payload('c'), link });
    await advance(1_000);
    rerender({ payload: payload('d'), link });
    await advance(5_000);
    // The debounce fired again, but nothing is sent alongside the running save.
    expect(savePositionDraft).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.resolve({ success: true, revision: 2 });
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(savePositionDraft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(savePositionDraft).mock.calls[1]![0]).toEqual({
      id: DRAFT_ID,
      baseRevision: 2,
      payload: payload('d'),
    });
    await advance(10_000);
    expect(savePositionDraft).toHaveBeenCalledTimes(2);
    expect(result.current.link).toEqual({ draftId: DRAFT_ID, revision: 3 });
    expect(result.current.isDirty).toBe(false);
  });

  it('stops autosaving on a revision conflict and resumes when the author keeps their version', async () => {
    vi.mocked(savePositionDraft)
      .mockResolvedValueOnce({
        error: 'draftConflict',
        currentRevision: 5,
        currentUpdatedAt: '2026-12-01T10:00:00.000Z',
      })
      .mockResolvedValue({ success: true, revision: 6 });
    const link = { draftId: DRAFT_ID, revision: 1 };
    const { rerender, result } = setup({ payload: payload('a'), link });
    await flushMicrotasks();

    rerender({ payload: payload('b'), link });
    await advance(5_000);
    expect(result.current.status).toBe('conflict');
    expect(result.current.conflict?.serverUpdatedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(result.current.isDirty).toBe(true);
    // The losing side is kept on the device until the author chooses.
    expect(pendingEntry(DRAFT_ID)).toMatchObject({ baseRevision: 1, payload: payload('b') });

    rerender({ payload: payload('c'), link });
    await advance(POSITION_DRAFT_RETRY_MS * 2);
    expect(savePositionDraft).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.conflict!.keepMine();
    });
    expect(savePositionDraft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(savePositionDraft).mock.calls[1]![0]).toEqual({
      id: DRAFT_ID,
      baseRevision: 5,
      payload: payload('c'),
    });
    expect(result.current.conflict).toBeNull();
    expect(result.current.status).toBe('saved');
    expect(pendingEntry(DRAFT_ID)).toBeNull();

    rerender({ payload: payload('d'), link });
    await advance(5_000);
    expect(savePositionDraft).toHaveBeenCalledTimes(3);
    expect(vi.mocked(savePositionDraft).mock.calls[2]![0]).toMatchObject({ baseRevision: 6 });
  });

  it('reopens the first step from the server copy when the author chooses it', async () => {
    vi.mocked(savePositionDraft).mockResolvedValue({
      error: 'draftConflict',
      currentRevision: 5,
      currentUpdatedAt: '2026-12-01T10:00:00.000Z',
    });
    window.sessionStorage.setItem(PUZZLE_SLOT_KEY, '{"stale":true}');
    const link = { draftId: DRAFT_ID, revision: 1 };
    const { rerender, result } = setup({ payload: payload('a'), link });
    await flushMicrotasks();
    rerender({ payload: payload('b'), link });
    await advance(5_000);

    act(() => {
      result.current.conflict!.useServer();
    });

    expect(window.sessionStorage.getItem(PUZZLE_SLOT_KEY)).toBeNull();
    expect(pendingEntry(DRAFT_ID)).toBeNull();
    expect(assign).toHaveBeenCalledWith(`/ja/practice/puzzle/new?draft=${DRAFT_ID}`);
  });

  it('keeps content on the device when the network fails, retries, and clears it once saved', async () => {
    vi.mocked(savePositionDraft)
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValueOnce({ success: true, revision: 2 });
    const link = { draftId: DRAFT_ID, revision: 1 };
    const { rerender, result } = setup({ payload: payload('a'), link });
    await flushMicrotasks();

    rerender({ payload: payload('b'), link });
    await advance(5_000);
    expect(result.current.status).toBe('pendingLocal');
    expect(result.current.isDirty).toBe(true);
    expect(pendingEntry(DRAFT_ID)).toMatchObject({
      kind: 'puzzle',
      draftId: DRAFT_ID,
      baseRevision: 1,
      payload: payload('b'),
    });

    await advance(POSITION_DRAFT_RETRY_MS);
    expect(savePositionDraft).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('saved');
    expect(pendingEntry(DRAFT_ID)).toBeNull();
  });

  it('retries a rate-limited save with the next change instead of waiting a minute', async () => {
    vi.mocked(savePositionDraft)
      .mockResolvedValueOnce({ error: 'rateLimited' })
      .mockResolvedValueOnce({ success: true, revision: 2 });
    const link = { draftId: DRAFT_ID, revision: 1 };
    const { rerender, result } = setup({ payload: payload('a'), link });
    await flushMicrotasks();

    rerender({ payload: payload('b'), link });
    await advance(5_000);
    expect(result.current.status).toBe('pendingLocal');

    rerender({ payload: payload('c'), link });
    await advance(5_000);
    expect(savePositionDraft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(savePositionDraft).mock.calls[1]![0].payload).toEqual(payload('c'));
    expect(pendingEntry(DRAFT_ID)).toBeNull();
  });

  it('re-sends content left on the device when the draft is opened again', async () => {
    window.localStorage.setItem(
      pendingKey(DRAFT_ID),
      JSON.stringify({
        v: 1,
        kind: 'puzzle',
        draftId: DRAFT_ID,
        baseRevision: 1,
        payload: payload('offline'),
        savedAt: '2026-12-01T00:00:00.000Z',
      })
    );
    vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 2 });
    setup({ payload: payload('offline'), link: { draftId: DRAFT_ID, revision: 1 } });
    await flushMicrotasks();

    expect(savePositionDraft).toHaveBeenCalledWith({
      id: DRAFT_ID,
      baseRevision: 1,
      payload: payload('offline'),
    });
    expect(pendingEntry(DRAFT_ID)).toBeNull();
  });

  it('saves on open when asked to, even though nothing changed since', async () => {
    vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 4 });
    setup({ payload: payload('a'), link: { draftId: DRAFT_ID, revision: 3 }, saveOnMount: true });
    await flushMicrotasks();

    expect(savePositionDraft).toHaveBeenCalledTimes(1);
  });

  it('does not take content it was asked to save on open for saved until it is', async () => {
    vi.mocked(savePositionDraft)
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValueOnce({ success: true, revision: 4 });
    const { result } = setup({
      payload: payload('a'),
      link: { draftId: DRAFT_ID, revision: 3 },
      saveOnMount: true,
    });
    await flushMicrotasks();
    expect(result.current.status).toBe('pendingLocal');
    expect(result.current.isDirty).toBe(true);

    const flush = async () => {
      let ok: boolean | null = null;
      await act(async () => {
        ok = await result.current.flush();
      });
      return ok;
    };
    expect(await flush()).toBe(false);
    expect(await flush()).toBe(true);
    expect(result.current.isDirty).toBe(false);
  });

  it('keeps the link but reports notFound when the draft is gone', async () => {
    vi.mocked(savePositionDraft).mockResolvedValue({ error: 'notFound' });
    const link = { draftId: DRAFT_ID, revision: 1 };
    const { rerender, result } = setup({ payload: payload('a'), link });
    await flushMicrotasks();

    rerender({ payload: payload('b'), link });
    await advance(5_000);

    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('notFound');
    expect(result.current.link).toEqual(link);
  });

  describe('flush', () => {
    it('saves right away instead of waiting for the debounce', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 2 });
      const link = { draftId: DRAFT_ID, revision: 1 };
      const { rerender, result } = setup({ payload: payload('a'), link });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link });

      let ok = false;
      await act(async () => {
        ok = await result.current.flush();
      });

      expect(ok).toBe(true);
      expect(savePositionDraft).toHaveBeenCalledTimes(1);
      expect(result.current.isDirty).toBe(false);
      await advance(10_000);
      expect(savePositionDraft).toHaveBeenCalledTimes(1);
    });

    it('resolves true without a request when the server already has the content', async () => {
      const link = { draftId: DRAFT_ID, revision: 1 };
      const { result } = setup({ payload: payload('a'), link });
      await flushMicrotasks();

      let ok = false;
      await act(async () => {
        ok = await result.current.flush();
      });

      expect(ok).toBe(true);
      expect(savePositionDraft).not.toHaveBeenCalled();
    });

    it('resolves false without rejecting when the save fails, keeping the content on the device', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      const link = { draftId: DRAFT_ID, revision: 1 };
      const { rerender, result } = setup({ payload: payload('a'), link });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link });

      await act(async () => {
        await expect(result.current.flush()).resolves.toBe(false);
      });

      expect(result.current.status).toBe('pendingLocal');
      expect(pendingEntry(DRAFT_ID)).toMatchObject({ payload: payload('b') });
    });

    it.each([
      ['a rate limit', { error: 'rateLimited' }, 'pendingLocal'],
      ['a refused save', { error: 'unexpected_error' }, 'error'],
      ['a draft that is gone', { error: 'notFound' }, 'error'],
      [
        'a revision conflict',
        {
          error: 'draftConflict',
          currentRevision: 3,
          currentUpdatedAt: '2026-12-13T00:00:00.000Z',
        },
        'conflict',
      ],
    ] as const)('resolves false on %s so the step move can stop', async (_, response, status) => {
      vi.mocked(savePositionDraft).mockResolvedValue(
        response as Awaited<ReturnType<typeof savePositionDraft>>
      );
      const link = { draftId: DRAFT_ID, revision: 1 };
      const { rerender, result } = setup({ payload: payload('a'), link });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link });

      await act(async () => {
        await expect(result.current.flush()).resolves.toBe(false);
      });

      expect(result.current.status).toBe(status);
    });

    it('keeps resolving false while a conflict waits for the author', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({
        error: 'draftConflict',
        currentRevision: 3,
        currentUpdatedAt: '2026-12-13T00:00:00.000Z',
      } as Awaited<ReturnType<typeof savePositionDraft>>);
      const link = { draftId: DRAFT_ID, revision: 1 };
      const { rerender, result } = setup({ payload: payload('a'), link });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link });
      await act(async () => {
        await result.current.flush();
      });
      expect(result.current.status).toBe('conflict');

      await act(async () => {
        await expect(result.current.flush()).resolves.toBe(false);
      });
      expect(savePositionDraft).toHaveBeenCalledTimes(1);
    });

    it('resolves true and does not create a draft when nothing is linked yet', async () => {
      const { result } = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();

      let ok = false;
      await act(async () => {
        ok = await result.current.flush();
      });

      expect(ok).toBe(true);
      expect(createPositionDraft).not.toHaveBeenCalled();
    });
  });

  it('keeps a failed first save as pending-new content and offers it on the next visit', async () => {
    vi.mocked(createPositionDraft).mockRejectedValue(new Error('Failed to fetch'));
    const first = setup({ payload: payload('lost'), link: null });
    await flushMicrotasks();
    await act(async () => {
      await first.result.current.save();
    });
    expect(first.result.current.status).toBe('pendingLocal');
    first.unmount();

    const second = setup({ payload: payload(''), link: null });
    await flushMicrotasks();
    expect(second.result.current.pendingNew?.payload).toEqual(payload('lost'));

    act(() => {
      second.result.current.pendingNew!.discard();
    });
    expect(second.result.current.pendingNew).toBeNull();
    expect(pendingEntry(null)).toBeNull();
  });

  it('reports the draft limit as an error code', async () => {
    vi.mocked(createPositionDraft).mockResolvedValue({ error: 'draftLimitReached' });
    const { result } = setup({ payload: payload('a'), link: null });
    await flushMicrotasks();

    await act(async () => {
      await result.current.save();
    });

    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('draftLimitReached');
    expect(result.current.link).toBeNull();
  });

  it('removes the draft and its device copies, treating an already-gone draft as removed', async () => {
    vi.mocked(deletePositionDraft).mockResolvedValue({ error: 'notFound' });
    window.sessionStorage.setItem(PUZZLE_SLOT_KEY, '{}');
    const { result } = setup({ payload: payload('a'), link: { draftId: DRAFT_ID, revision: 1 } });
    await flushMicrotasks();

    let removed = false;
    await act(async () => {
      removed = await result.current.remove();
    });

    expect(removed).toBe(true);
    expect(deletePositionDraft).toHaveBeenCalledWith({ id: DRAFT_ID });
    expect(window.sessionStorage.getItem(PUZZLE_SLOT_KEY)).toBeNull();
    expect(result.current.link).toBeNull();
  });

  it('does nothing for a guest', async () => {
    const { rerender, result } = setup({ payload: payload('a'), link: null }, { enabled: false });
    await flushMicrotasks();
    rerender({ payload: payload('b'), link: null });

    let ok = true;
    let flushed = false;
    await act(async () => {
      ok = await result.current.save();
      flushed = await result.current.flush();
    });
    await advance(10_000);

    expect(ok).toBe(false);
    // Nothing on the server to fall behind: a guest moves between steps freely.
    expect(flushed).toBe(true);
    expect(createPositionDraft).not.toHaveBeenCalled();
    expect(savePositionDraft).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });
});
