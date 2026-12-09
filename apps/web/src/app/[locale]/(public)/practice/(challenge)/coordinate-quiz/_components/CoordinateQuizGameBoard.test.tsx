// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CoordinateQuizGameBoard } from './CoordinateQuizGameBoard';

vi.mock('@/i18n/use-safe-translations');

vi.mock('./CoordinateQuizBoard', () => ({
  CoordinateQuizBoard: () => null,
}));

const QUESTION = { targetSquare: 'e4', orientation: 'white' } as const;

function renderBoard(overrides: Partial<Parameters<typeof CoordinateQuizGameBoard>[0]>) {
  return render(
    <CoordinateQuizGameBoard
      currentQuestion={QUESTION}
      onSquareClick={() => {}}
      lastClickedSquare={null}
      showFeedback={false}
      isCorrect={false}
      countdown={null}
      {...overrides}
    />
  );
}

describe('CoordinateQuizGameBoard target coordinate', () => {
  it('shows the target while the question awaits an answer', () => {
    renderBoard({});

    expect(screen.queryByText('e4')).not.toBeNull();
  });

  // A server-run challenge keeps showFeedback up until the next question
  // arrives, so this also covers that wait: the answered coordinate must not
  // come back as if it were a new prompt.
  it('keeps the answered target off the board during feedback', () => {
    renderBoard({ showFeedback: true, lastClickedSquare: 'd4' });

    expect(screen.queryByText('e4')).toBeNull();
  });
});

describe('CoordinateQuizGameBoard countdown', () => {
  // The board carries no coordinates, so only the side to move and the target
  // would give the question away; both stay out while the count runs over the
  // board.
  it('leaves the side and the target out while counting down', () => {
    renderBoard({ countdown: 1 });

    expect(screen.getByTestId('countdown-overlay').textContent).toBe('1');
    expect(screen.queryByText('e4')).toBeNull();
    expect(screen.queryByText('whiteToMove')).toBeNull();
  });

  it('draws no blur of its own over the board', () => {
    renderBoard({ countdown: 2 });

    expect(screen.getByTestId('countdown-overlay').className).not.toContain('backdrop-blur');
  });
});
