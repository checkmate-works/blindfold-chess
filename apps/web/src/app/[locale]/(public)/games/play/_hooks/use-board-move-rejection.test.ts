import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useBoardMoveRejection } from './use-board-move-rejection';

function setup(initialPly = 4) {
  const recordInvalid = vi.fn();
  const clearTypedError = vi.fn();
  const hook = renderHook(
    ({ ply }) => useBoardMoveRejection({ ply, recordInvalid, clearTypedError }),
    { initialProps: { ply: initialPly } }
  );
  return { ...hook, recordInvalid, clearTypedError };
}

describe('useBoardMoveRejection', () => {
  it('names the refused board move and counts it exactly once', () => {
    const { result, recordInvalid } = setup();

    act(() => result.current.rejectBoardMove('Nxe5', { from: 'f3', to: 'e5' }));

    expect(result.current.rejectedAttempt).toBe('Nxe5');
    expect(recordInvalid).toHaveBeenCalledTimes(1);
    expect(recordInvalid).toHaveBeenCalledWith('Nxe5', { from: 'f3', to: 'e5' });
  });

  it("replaces a typed move's error, so only the latest refusal is shown", () => {
    const { result, clearTypedError } = setup();

    act(() => result.current.rejectBoardMove('Bb5'));

    expect(clearTypedError).toHaveBeenCalledTimes(1);
  });

  it('is taken away by the next input or submission', () => {
    const { result } = setup();

    act(() => result.current.rejectBoardMove('Bb5'));
    act(() => result.current.clearBoardRejection());

    expect(result.current.rejectedAttempt).toBeNull();
  });

  it('stops describing the board once a move is made or taken back', () => {
    const { result, rerender } = setup(4);

    act(() => result.current.rejectBoardMove('Bb5'));
    rerender({ ply: 5 });

    expect(result.current.rejectedAttempt).toBeNull();
  });

  it('still announces a refusal the board could not name', () => {
    const { result } = setup();

    act(() => result.current.rejectBoardMove());

    expect(result.current.rejectedAttempt).toBe('');
  });
});
