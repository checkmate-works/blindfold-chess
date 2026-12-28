// @vitest-environment jsdom
/**
 * Server draft sync: the row is created 5 seconds after the content first
 * differs from what the editor opened with, later changes are saved the same
 * way with at most one request in
 * flight, a revision conflict stops autosave until the author chooses, and
 * content the server did not take is kept in localStorage until a save
 * succeeds.
 */
import {
  POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS,
  POSITION_DRAFT_RETRY_MS,
  type PositionDraftPayload,
  positionDraftPayloadKey,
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
  paused?: boolean;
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
  it('creates nothing for an editor that is opened and left untouched', async () => {
    const { unmount, result } = setup({ payload: payload('Puzzle 2026-12-28'), link: null });
    await advance(60_000);
    unmount();
    await advance(60_000);

    expect(result.current.isDirty).toBe(false);
    expect(createPositionDraft).not.toHaveBeenCalled();
    expect(pendingEntry(null)).toBeNull();
  });

  it.each([
    ['spaces around the title', { title: ' a ' }],
    ['clearing a board that was empty', { fen: '8/8/8/8/8/8/8/8 w - - 0 1' }],
  ])('does not take %s for a change', async (_label, change) => {
    const opened = { ...payload('a'), fen: '' };
    const { rerender } = setup({ payload: opened, link: null });
    await flushMicrotasks();
    rerender({ payload: { ...opened, ...change }, link: null });
    await advance(60_000);
    expect(createPositionDraft).not.toHaveBeenCalled();
  });

  it('creates nothing when the change is taken back in time', async () => {
    const { rerender } = setup({ payload: payload('a'), link: null });
    await flushMicrotasks();
    rerender({ payload: payload('b'), link: null });
    await advance(4_000);
    rerender({ payload: payload('a'), link: null });
    await advance(60_000);
    expect(createPositionDraft).not.toHaveBeenCalled();
  });

  it('creates the draft 5 seconds after the first change, and saves later changes the same way', async () => {
    vi.mocked(createPositionDraft).mockResolvedValue({ success: true, id: DRAFT_ID, revision: 1 });
    vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 2 });
    const { rerender, result, onLinkChange } = setup({ payload: payload('opened'), link: null });
    await flushMicrotasks();

    rerender({ payload: payload('a'), link: null });
    expect(result.current.isDirty).toBe(true);
    await advance(POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS - 1);
    expect(createPositionDraft).not.toHaveBeenCalled();
    await advance(1);
    expect(createPositionDraft).toHaveBeenCalledExactlyOnceWith({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      kind: 'puzzle',
      payload: payload('a'),
    });
    expect(onLinkChange).toHaveBeenLastCalledWith({ draftId: DRAFT_ID, revision: 1 });
    expect(result.current.link).toEqual({ draftId: DRAFT_ID, revision: 1 });
    expect(result.current.isDirty).toBe(false);
    expect(result.current.status).toBe('saved');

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

  it('names the saves that got no answer until one does', async () => {
    vi.mocked(savePositionDraft)
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValueOnce({ success: true, revision: 4 })
      .mockResolvedValueOnce({ success: true, revision: 5 });
    const link = { draftId: DRAFT_ID, revision: 1 };
    const { rerender } = setup({ payload: payload('a'), link });
    await flushMicrotasks();
    for (const title of ['b', 'c', 'd', 'e']) {
      rerender({ payload: payload(title), link });
      await advance(5_000);
    }

    const sent = vi.mocked(savePositionDraft).mock.calls.map(([input]) => input.unansweredKeys);
    const key = (title: string) => positionDraftPayloadKey(payload(title));
    expect(sent).toEqual([undefined, [key('b')], [key('b'), key('c')], undefined]);
  });

  it.each([
    ['its answer is lost', () => Promise.reject(new Error('Failed to fetch'))],
    ['it is still on its way', () => new Promise<never>(() => {})],
  ])('names a save to the next visit when the tab is closed after %s', async (_, answer) => {
    vi.mocked(savePositionDraft)
      .mockImplementationOnce(answer)
      .mockResolvedValue({ success: true, revision: 3 });
    const link = { draftId: DRAFT_ID, revision: 1 };
    const first = setup({ payload: payload('a'), link });
    await flushMicrotasks();
    first.rerender({ payload: payload('b'), link });
    await advance(5_000);
    first.rerender({ payload: payload('c'), link });
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    await flushMicrotasks();
    // The tab is gone with all it held in memory; only the device's copy is left.
    vi.mocked(savePositionDraft).mockClear();
    const kept = pendingEntry(DRAFT_ID);
    expect(kept.payload).toEqual(payload('c'));

    const next = setup({ payload: kept.payload, link, saveOnMount: true });
    await flushMicrotasks();
    expect(vi.mocked(savePositionDraft).mock.calls[0]![0]).toEqual({
      id: DRAFT_ID,
      baseRevision: 1,
      payload: payload('c'),
      unansweredKeys: [positionDraftPayloadKey(payload('b'))],
    });
    expect(next.result.current.status).toBe('saved');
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

    it('creates no draft for untouched content', async () => {
      const { result } = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();

      await act(async () => {
        await expect(result.current.flush()).resolves.toBe(true);
      });

      expect(createPositionDraft).not.toHaveBeenCalled();
    });

    it('creates the draft of changed content without waiting for the debounce', async () => {
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      });
      const { rerender, result } = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link: null });

      await act(async () => {
        await expect(result.current.flush()).resolves.toBe(true);
      });

      expect(result.current.link).toEqual({ draftId: DRAFT_ID, revision: 1 });
      await advance(10_000);
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
    });

    it('lets the author move on when no draft could be created', async () => {
      vi.mocked(createPositionDraft).mockResolvedValue({ error: 'draftLimitReached' });
      const { rerender, result } = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link: null });

      await act(async () => {
        await expect(result.current.flush()).resolves.toBe(true);
      });

      expect(result.current.link).toBeNull();
      expect(pendingEntry(null)).toMatchObject({ payload: payload('b') });
    });

    it('starts no draft for publishing, but waits for one already being created', async () => {
      const creating = deferred<Awaited<ReturnType<typeof createPositionDraft>>>();
      vi.mocked(createPositionDraft).mockReturnValueOnce(creating.promise);
      const { rerender, result } = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link: null });

      await act(async () => {
        await expect(result.current.flush({ createDraft: false })).resolves.toBe(true);
      });
      expect(createPositionDraft).not.toHaveBeenCalled();

      rerender({ payload: payload('c'), link: null });
      await advance(5_000);
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
      let settled = false;
      const flushed = result.current.flush({ createDraft: false }).then(() => {
        settled = true;
      });
      await advance(1_000);
      expect(settled).toBe(false);
      await act(async () => {
        creating.resolve({ success: true, id: DRAFT_ID, revision: 1 });
        await flushed;
      });
      expect(result.current.link).toEqual({ draftId: DRAFT_ID, revision: 1 });
    });
  });

  describe('work that could not become a draft', () => {
    async function failFirstSave() {
      vi.mocked(createPositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      const editor = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      editor.rerender({ payload: payload('lost'), link: null });
      await advance(5_000);
      return editor;
    }

    it('stays on the device and is offered on the next visit', async () => {
      const first = await failFirstSave();
      expect(first.result.current.status).toBe('pendingLocal');
      first.unmount();
      await flushMicrotasks();

      const second = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      expect(second.result.current.pendingNew?.payload).toEqual(payload('lost'));
      expect(second.result.current.isDirty).toBe(false);

      act(() => {
        second.result.current.pendingNew!.discard();
      });
      expect(second.result.current.pendingNew).toBeNull();
      expect(pendingEntry(null)).toBeNull();
    });

    /** The ids the creates so far were sent under. */
    const sentIds = () => vi.mocked(createPositionDraft).mock.calls.map(([input]) => input.id);

    it('goes on as the draft an unanswered create has made after all', async () => {
      const editor = await failFirstSave();
      vi.mocked(createPositionDraft).mockResolvedValue({ error: 'draftExists' });
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 2 });
      editor.rerender({ payload: payload('edited on'), link: null });
      await advance(5_000);

      const [id, again] = sentIds();
      expect(again).toBe(id);
      expect(savePositionDraft).toHaveBeenCalledExactlyOnceWith({
        id,
        baseRevision: 1,
        payload: payload('edited on'),
        unansweredKeys: [positionDraftPayloadKey(payload('lost'))],
      });
      expect(editor.result.current.link).toEqual({ draftId: id, revision: 2 });
      expect(editor.result.current.status).toBe('saved');
      expect(editor.onLinkChange).toHaveBeenLastCalledWith({ draftId: id, revision: 2 });
      expect(pendingEntry(null)).toBeNull();
      expect(pendingEntry(id!)).toBeNull();
    });

    it('is kept under the draft when saving into that one fails', async () => {
      const editor = await failFirstSave();
      vi.mocked(createPositionDraft).mockResolvedValue({ error: 'draftExists' });
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      await advance(POSITION_DRAFT_RETRY_MS);

      expect(editor.result.current.status).toBe('pendingLocal');
      expect(pendingEntry(null)).toBeNull();
      expect(pendingEntry(sentIds()[0]!)).toMatchObject({
        baseRevision: 1,
        payload: payload('lost'),
      });
    });

    it('is sent under the same id by a later visit', async () => {
      (await failFirstSave()).unmount();
      await flushMicrotasks();
      const second = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      act(() => second.result.current.pendingNew!.adopt());
      second.rerender({ payload: payload('lost'), link: null });
      await advance(5_000);
      const [first, again] = sentIds();
      expect(first).toBeDefined();
      expect(again).toBe(first);
    });

    it('does not lend its id to the work started instead', async () => {
      (await failFirstSave()).unmount();
      await flushMicrotasks();
      const [lostId] = sentIds();
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      });
      const second = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      second.rerender({ payload: payload('other'), link: null });
      await advance(5_000);
      expect(sentIds().at(-1)).not.toBe(lostId);
      expect(pendingEntry(null)).toMatchObject({ payload: payload('lost'), newDraftId: lostId });
    });

    it('is saved by itself once restored', async () => {
      (await failFirstSave()).unmount();
      await flushMicrotasks();
      const second = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      });

      act(() => second.result.current.pendingNew!.adopt());
      second.rerender({ payload: payload('lost'), link: null });
      expect(second.result.current.pendingNew).toBeNull();
      expect(pendingEntry(null)).not.toBeNull();
      await advance(5_000);

      expect(second.result.current.status).toBe('saved');
      expect(pendingEntry(null)).toBeNull();
    });

    // What a step move leaves behind when the server refused the draft.
    it('goes on being unsaved in the next step, which shows the same content', async () => {
      (await failFirstSave()).unmount();
      await flushMicrotasks();
      vi.mocked(createPositionDraft).mockClear();
      const next = setup({ payload: payload('lost'), link: null });
      await flushMicrotasks();

      expect(next.result.current.pendingNew).toBeNull();
      expect(next.result.current.isDirty).toBe(true);
      await advance(5_000);
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
    });

    it('survives the draft of the work started instead', async () => {
      (await failFirstSave()).unmount();
      await flushMicrotasks();
      const second = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      second.rerender({ payload: payload('new work'), link: null });
      // Leaving now would have to push one of the two out.
      expect(second.result.current.unsavedAtRisk).toBe(true);

      await advance(5_000);
      // Refused as well: the newer work has the place, for now.
      expect(pendingEntry(null)).toMatchObject({ payload: payload('new work') });

      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      });
      await advance(POSITION_DRAFT_RETRY_MS);
      expect(second.result.current.status).toBe('saved');
      expect(pendingEntry(null)).toMatchObject({ payload: payload('lost') });
    });

    describe('is deleted should the server have it after all, unless it was saved since,', () => {
      const expectDeleted = () =>
        expect(deletePositionDraft).toHaveBeenCalledExactlyOnceWith({
          id: sentIds()[0],
          revision: 1,
        });

      it('when it is published without a draft', async () => {
        const deleting = deferred<{ success: true }>();
        const editor = await failFirstSave();
        vi.mocked(deletePositionDraft).mockReturnValue(deleting.promise);
        let left = false;
        await act(async () => {
          await editor.result.current.flush({ createDraft: false });
          void editor.result.current.forgetPublished().then(() => (left = true));
        });
        expectDeleted();
        // The next page must not list it any more.
        expect(left).toBe(false);
        await act(async () => deleting.resolve({ success: true }));
        expect(left).toBe(true);
      });

      it('when it is published from the next step', async () => {
        const first = await failFirstSave();
        first.unmount();
        await flushMicrotasks();
        vi.mocked(createPositionDraft).mockClear();
        const next = setup({ payload: payload('lost'), link: null });
        await flushMicrotasks();
        const { newDraftId } = pendingEntry(null);
        await act(() => next.result.current.forgetPublished());
        expect(deletePositionDraft).toHaveBeenCalledExactlyOnceWith({
          id: newDraftId,
          revision: 1,
        });
      });

      it('when it is turned down on the next visit', async () => {
        const first = await failFirstSave();
        first.unmount();
        await flushMicrotasks();
        const second = setup({ payload: payload(''), link: null });
        await flushMicrotasks();
        await act(async () => second.result.current.pendingNew!.discard());
        expectDeleted();
      });

      it('when the form is started over', async () => {
        const editor = await failFirstSave();
        editor.rerender({ payload: payload('reset'), link: null });
        await act(async () => editor.result.current.markUntouched());
        expectDeleted();
      });

      it('when it is edited back to what the editor opened with', async () => {
        const editor = await failFirstSave();
        editor.rerender({ payload: payload(''), link: null });
        await flushMicrotasks();
        expectDeleted();

        // Going on after that is a new draft, not the one deleted.
        editor.rerender({ payload: payload('again'), link: null });
        await advance(5_000);
        expect(sentIds()[1]).not.toBe(sentIds()[0]);
      });

      it('and publishing goes on when that fails', async () => {
        const editor = await failFirstSave();
        vi.mocked(deletePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
        await act(() => editor.result.current.forgetPublished());
        expectDeleted();
        expect(pendingEntry(null)).toBeNull();
      });
    });

    it('asks for no deletion when the server refused to create it', async () => {
      vi.mocked(createPositionDraft).mockResolvedValue({ error: 'draftLimitReached' });
      const editor = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      editor.rerender({ payload: payload('a'), link: null });
      await advance(5_000);
      await act(() => editor.result.current.forgetPublished());
      expect(deletePositionDraft).not.toHaveBeenCalled();
    });

    it('keeps the draft whose creation is answered after the form was started over', async () => {
      const creating = deferred<{ success: true; id: string; revision: number }>();
      vi.mocked(createPositionDraft).mockReturnValue(creating.promise);
      const editor = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      editor.rerender({ payload: payload('a'), link: null });
      await advance(5_000);
      act(() => editor.result.current.markUntouched());
      await act(async () => creating.resolve({ success: true, id: sentIds()[0]!, revision: 1 }));
      expect(editor.result.current.link?.draftId).toBe(sentIds()[0]);
      expect(deletePositionDraft).not.toHaveBeenCalled();
    });

    it('is forgotten when edited back to what the editor opened with', async () => {
      const editor = await failFirstSave();
      editor.rerender({ payload: payload(''), link: null });
      await flushMicrotasks();
      expect(pendingEntry(null)).toBeNull();
      expect(editor.result.current.status).toBe('idle');
    });
  });

  describe('a full drafts list', () => {
    async function reachLimit() {
      vi.mocked(createPositionDraft).mockResolvedValue({ error: 'draftLimitReached' });
      const editor = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();
      editor.rerender({ payload: payload('b'), link: null });
      await advance(5_000);
      return editor;
    }

    it('is reported as an error code, and asks before leaving', async () => {
      const { result } = await reachLimit();
      expect(result.current.status).toBe('error');
      expect(result.current.errorCode).toBe('draftLimitReached');
      expect(result.current.link).toBeNull();
      expect(result.current.unsavedAtRisk).toBe(true);
    });

    it('is not asked about again with every change, whose content stays on the device', async () => {
      const { rerender, result } = await reachLimit();
      rerender({ payload: payload('c'), link: null });
      await advance(5_000);
      expect(createPositionDraft).toHaveBeenCalledTimes(1);
      expect(result.current.errorCode).toBe('draftLimitReached');
      expect(pendingEntry(null)).toMatchObject({ payload: payload('c') });
    });

    it('is asked about again when the author comes back to the tab', async () => {
      const { result } = await reachLimit();
      vi.mocked(createPositionDraft).mockResolvedValue({
        success: true,
        id: DRAFT_ID,
        revision: 1,
      });
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(result.current.link).toEqual({ draftId: DRAFT_ID, revision: 1 });
    });
  });

  describe('leaving', () => {
    it('sends the changes that were still waiting, without asking', async () => {
      vi.mocked(savePositionDraft).mockResolvedValue({ success: true, revision: 2 });
      const link = { draftId: DRAFT_ID, revision: 1 };
      const { rerender, result, unmount } = setup({ payload: payload('a'), link });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link });
      expect(result.current.unsavedAtRisk).toBe(false);

      unmount();
      expect(pendingEntry(DRAFT_ID)).toMatchObject({ payload: payload('b') });
      await flushMicrotasks();
      expect(savePositionDraft).toHaveBeenCalledTimes(1);
      expect(pendingEntry(DRAFT_ID)).toBeNull();
    });

    it('creates the draft of new work, and the next editor waits for it instead of offering it', async () => {
      const creating = deferred<Awaited<ReturnType<typeof createPositionDraft>>>();
      vi.mocked(createPositionDraft).mockReturnValueOnce(creating.promise);
      const first = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      first.rerender({ payload: payload('left'), link: null });
      first.unmount();

      const second = setup({ payload: payload(''), link: null });
      await flushMicrotasks();
      expect(pendingEntry(null)).not.toBeNull();
      expect(second.result.current.pendingNew).toBeNull();
      creating.resolve({ success: true, id: DRAFT_ID, revision: 1 });
      await flushMicrotasks();

      expect(second.result.current.pendingNew).toBeNull();
      expect(pendingEntry(null)).toBeNull();
    });

    it('leaves content that did not get through to the device, without retrying', async () => {
      vi.mocked(savePositionDraft).mockRejectedValue(new Error('Failed to fetch'));
      const link = { draftId: DRAFT_ID, revision: 1 };
      const { rerender, unmount } = setup({ payload: payload('a'), link });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link });
      unmount();
      await advance(POSITION_DRAFT_RETRY_MS * 2);
      expect(savePositionDraft).toHaveBeenCalledTimes(1);
      expect(pendingEntry(DRAFT_ID)).toMatchObject({ payload: payload('b') });
    });

    it('keeps the changes on the device when the tab is closed', async () => {
      const { rerender } = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link: null });
      window.dispatchEvent(new Event('pagehide'));
      expect(pendingEntry(null)).toMatchObject({ payload: payload('b') });
    });

    it('saves nothing by itself while paused', async () => {
      const { rerender, unmount } = setup({ payload: payload('a'), link: null });
      await flushMicrotasks();
      rerender({ payload: payload('b'), link: null, paused: true });
      await advance(60_000);
      unmount();
      await flushMicrotasks();
      expect(createPositionDraft).not.toHaveBeenCalled();
      expect(pendingEntry(null)).toBeNull();
    });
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

  it('does not create a deleted draft again until its content changes', async () => {
    vi.mocked(deletePositionDraft).mockResolvedValue({ success: true });
    vi.mocked(createPositionDraft).mockResolvedValue({ success: true, id: 'new', revision: 1 });
    const { rerender, result, unmount } = setup({
      payload: payload('a'),
      link: { draftId: DRAFT_ID, revision: 1 },
    });
    await flushMicrotasks();
    rerender({ payload: payload('b'), link: { draftId: DRAFT_ID, revision: 1 } });
    await act(async () => {
      await result.current.remove();
    });
    rerender({ payload: payload('b'), link: null });
    await advance(60_000);
    expect(result.current.isDirty).toBe(false);
    expect(createPositionDraft).not.toHaveBeenCalled();

    rerender({ payload: payload('c'), link: null });
    await advance(5_000);
    expect(createPositionDraft).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('starts over from the content on screen when told that it is untouched', async () => {
    vi.mocked(createPositionDraft).mockRejectedValue(new Error('Failed to fetch'));
    const { rerender, result } = setup({ payload: payload('a'), link: null });
    await flushMicrotasks();
    rerender({ payload: payload('b'), link: null });
    await advance(5_000);
    rerender({ payload: payload('reset'), link: null });
    act(() => result.current.markUntouched());
    await advance(POSITION_DRAFT_RETRY_MS * 2);

    expect(createPositionDraft).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('idle');
    expect(pendingEntry(null)).toBeNull();
  });

  it('does nothing for a guest', async () => {
    const { rerender, result } = setup({ payload: payload('a'), link: null }, { enabled: false });
    await flushMicrotasks();
    rerender({ payload: payload('b'), link: null });

    let flushed = false;
    await act(async () => {
      flushed = await result.current.flush();
    });
    await advance(10_000);

    // Nothing on the server to fall behind: a guest moves between steps freely.
    expect(flushed).toBe(true);
    expect(createPositionDraft).not.toHaveBeenCalled();
    expect(savePositionDraft).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });
});
