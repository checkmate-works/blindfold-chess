import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useFenBoardEditor } from './use-fen-board-editor';

describe('useFenBoardEditor', () => {
  it('keeps the pieces when the side to move changes before the kings are placed', () => {
    const { result } = renderHook(() => useFenBoardEditor());
    act(() => result.current.handleBoardChange('8/8/8/3q4/8/8/4P3/8 w - - 0 1'));

    act(() => result.current.handleSideToMoveChange('b'));
    expect(result.current.boardFen).toBe('8/8/8/3q4/8/8/4P3/8 b - - 0 1');
    expect(result.current.fenInput).toBe(result.current.boardFen);

    act(() => result.current.handleSideToMoveChange('w'));
    expect(result.current.boardFen).toBe('8/8/8/3q4/8/8/4P3/8 w - - 0 1');
  });

  it('keeps the castling rights but drops the en-passant target when the side to move changes', () => {
    const { result } = renderHook(() =>
      useFenBoardEditor({
        initialFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
      })
    );

    act(() => result.current.handleSideToMoveChange('w'));
    expect(result.current.boardFen).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1'
    );
    expect(result.current.isFenValid).toBe(true);
  });

  it('keeps the side to move when the board is cleared or filled', () => {
    const { result } = renderHook(() =>
      useFenBoardEditor({ initialFen: '4k3/8/8/8/8/8/8/4K2R b - - 0 1' })
    );

    act(() => result.current.handleClearBoard());
    expect(result.current.sideToMove).toBe('b');
    expect(result.current.boardFen).toBe('8/8/8/8/8/8/8/8 b - - 0 1');

    act(() => result.current.handleLoadStart());
    expect(result.current.boardFen).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1'
    );
  });
});
