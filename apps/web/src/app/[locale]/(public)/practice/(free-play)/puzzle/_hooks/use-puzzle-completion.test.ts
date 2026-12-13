// @vitest-environment jsdom
/**
 * The solve handshake's EXP grant, and what happens when the grant's Server
 * Action is unknown to the deployment now serving the site or is answered by
 * a Bot Protection challenge: the save is stashed for the result page and the
 * result page is loaded as a fresh document instead of a client-side push.
 */
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { savePuzzleResult } from '../_actions/savePuzzleResult';
import { takePendingPuzzleSave } from '../_lib/puzzle-result-storage';
import { usePuzzleCompletion } from './use-puzzle-completion';

const push = vi.fn();
vi.mock('@/i18n/routing', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/i18n/use-safe-locale', () => ({ useSafeLocale: () => 'en' }));
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));
vi.mock('@blindfold-chess/features/streak', () => ({ currentTimeZone: () => 'Europe/Stockholm' }));
vi.mock('../_actions/savePuzzleResult', () => ({ savePuzzleResult: vi.fn() }));

const assign = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  push.mockReset();
  assign.mockReset();
  vi.mocked(savePuzzleResult).mockReset();
  window.sessionStorage.clear();
  vi.stubGlobal('location', { ...window.location, assign });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function solve() {
  const rendered = renderHook(() => usePuzzleCompletion({ positionId: 'p1', fen: 'fen' }));
  const { result } = rendered;
  act(() => {
    result.current.finishSolve({
      solutionLine: 'Bb5 a6',
      attempts: [{ move: 'Bb5', isCorrect: true }] as never,
      playerMoveCount: 1,
      peekCount: 2,
      playerMoves: ['Bb5'],
    });
  });
  return rendered;
}

describe('usePuzzleCompletion', () => {
  it('pushes to the result with the grant id once the save resolves', async () => {
    vi.mocked(savePuzzleResult).mockResolvedValue({ success: true, expEventId: 'ev1' });

    solve();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(push).toHaveBeenCalledWith('/practice/puzzle/p1/result?grant=ev1');
    expect(assign).not.toHaveBeenCalled();
  });

  it('does not navigate to the result once the player has left the puzzle', async () => {
    vi.mocked(savePuzzleResult).mockResolvedValue({ success: true });

    const { unmount } = solve();
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(push).not.toHaveBeenCalled();
    expect(savePuzzleResult).toHaveBeenCalledTimes(1);
  });

  it('grants EXP only for the moves the player found, not those a hint played', async () => {
    vi.mocked(savePuzzleResult).mockResolvedValue({ success: true });

    const { result } = renderHook(() => usePuzzleCompletion({ positionId: 'p1', fen: 'fen' }));
    act(() => {
      result.current.finishSolve({
        solutionLine: 'Nf7+ Kg8 Nh6+ Kh8 Qg8+',
        attempts: [
          { move: 'Nf7+', isCorrect: true },
          { move: 'Nh6+', isCorrect: true, hinted: true },
          { move: 'Qh5', isCorrect: false },
          { move: 'Qg8+', isCorrect: true },
        ],
        playerMoveCount: 3,
        peekCount: 0,
        playerMoves: ['Nf7+', 'Nh6+', 'Qg8+'],
      });
    });

    expect(savePuzzleResult).toHaveBeenCalledWith(
      { playerMoveCount: 2, incorrectAttempts: 1, peekCount: 0 },
      'Europe/Stockholm'
    );
  });

  it('stashes the save and reloads into the result page when the action is unknown to the server', async () => {
    vi.mocked(savePuzzleResult).mockRejectedValue(
      new UnrecognizedActionError('Server Action "abc" was not found on the server.')
    );

    solve();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(assign).toHaveBeenCalledWith('/en/practice/puzzle/p1/result');
    expect(push).not.toHaveBeenCalled();
    expect(takePendingPuzzleSave('p1')).toEqual({
      input: { playerMoveCount: 1, incorrectAttempts: 0, peekCount: 2 },
      timeZone: 'Europe/Stockholm',
    });
  });

  it('still reloads when the rejection arrives after the push', async () => {
    let reject: (err: unknown) => void = () => {};
    vi.mocked(savePuzzleResult).mockReturnValue(
      new Promise((_, r) => {
        reject = r;
      })
    );

    solve();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(push).toHaveBeenCalledWith('/practice/puzzle/p1/result');

    await act(async () => {
      reject(new UnrecognizedActionError('not found'));
    });

    expect(assign).toHaveBeenCalledWith('/en/practice/puzzle/p1/result');
  });

  it('stashes the save and reloads into the result page when a challenge answered the action', async () => {
    vi.mocked(savePuzzleResult).mockRejectedValue(
      new Error('An unexpected response was received from the server.')
    );

    solve();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(assign).toHaveBeenCalledWith('/en/practice/puzzle/p1/result');
    expect(push).not.toHaveBeenCalled();
    expect(takePendingPuzzleSave('p1')).toEqual({
      input: { playerMoveCount: 1, incorrectAttempts: 0, peekCount: 2 },
      timeZone: 'Europe/Stockholm',
    });
  });

  it('does not resend when the server answered with its own error text', async () => {
    vi.mocked(savePuzzleResult).mockRejectedValue(new Error('Body exceeded 1 MB limit.'));

    solve();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(assign).not.toHaveBeenCalled();
    expect(takePendingPuzzleSave('p1')).toBeNull();
  });

  it('does not stash anything for other failures', async () => {
    vi.mocked(savePuzzleResult).mockRejectedValue(new Error('network'));

    solve();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(push).toHaveBeenCalledWith('/practice/puzzle/p1/result');
    expect(assign).not.toHaveBeenCalled();
    expect(takePendingPuzzleSave('p1')).toBeNull();
  });
});
