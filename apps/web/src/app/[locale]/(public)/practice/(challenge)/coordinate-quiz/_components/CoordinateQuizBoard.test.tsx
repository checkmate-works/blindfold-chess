// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CoordinateQuizBoard } from './CoordinateQuizBoard';

vi.mock('@/app/[locale]/_contexts/GamePreferencesContext', () => ({
  useGamePreferences: () => ({ preferences: { boardTheme: 'monotone' }, isLoaded: true }),
}));

/** The piece drawn on a square, as "wk" / "bp", or null for an empty square. */
function pieceOn(square: string): string | null {
  return (
    screen
      .getByRole('button', { name: square })
      .querySelector('[data-starting-piece]')
      ?.getAttribute('data-starting-piece') ?? null
  );
}

/** Squares in the order the board draws them: left to right, top row first. */
function drawnSquares(): (string | null)[] {
  return screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'));
}

describe('CoordinateQuizBoard starting position', () => {
  it('draws an empty board unless asked for the pieces', () => {
    const { container } = render(
      <CoordinateQuizBoard orientation="white" onSquareClick={() => {}} />
    );

    expect(container.querySelectorAll('[data-starting-piece]')).toHaveLength(0);
  });

  it('draws the 32 starting pieces on their squares when asked', () => {
    const { container } = render(
      <CoordinateQuizBoard orientation="white" onSquareClick={() => {}} showStartingPosition />
    );

    expect(container.querySelectorAll('[data-starting-piece]')).toHaveLength(32);
    expect(pieceOn('e1')).toBe('wk');
    expect(pieceOn('d8')).toBe('bq');
    expect(pieceOn('a2')).toBe('wp');
    expect(pieceOn('e4')).toBeNull();
  });

  it('keeps every piece on its own square when the board is turned to Black', () => {
    render(
      <CoordinateQuizBoard orientation="black" onSquareClick={() => {}} showStartingPosition />
    );

    // Turned to Black, h1 is the top-left corner and White's pieces fill the
    // top two rows, the king left of the queen.
    expect(drawnSquares().slice(0, 8)).toEqual(['h1', 'g1', 'f1', 'e1', 'd1', 'c1', 'b1', 'a1']);
    expect(pieceOn('h1')).toBe('wr');
    expect(pieceOn('e1')).toBe('wk');
    expect(pieceOn('d1')).toBe('wq');
    expect(pieceOn('e8')).toBe('bk');
    expect(pieceOn('h7')).toBe('bp');
  });

  it('still answers a click on a square that holds a piece', () => {
    const onSquareClick = vi.fn();
    render(
      <CoordinateQuizBoard orientation="white" onSquareClick={onSquareClick} showStartingPosition />
    );

    const square = screen.getByRole('button', { name: 'e1' });
    // The piece itself takes no pointer events, so the press lands on the
    // square under it.
    expect(square.querySelector('[data-starting-piece]')?.getAttribute('class')).toContain(
      'pointer-events-none'
    );
    fireEvent.click(square);

    expect(onSquareClick).toHaveBeenCalledWith('e1');
  });

  it('keeps the pieces while the answer is highlighted', () => {
    render(
      <CoordinateQuizBoard
        orientation="white"
        onSquareClick={() => {}}
        showStartingPosition
        highlightedSquares={{ e2: 'incorrect', e1: 'target' }}
      />
    );

    expect(pieceOn('e2')).toBe('wp');
    expect(pieceOn('e1')).toBe('wk');
  });
});
