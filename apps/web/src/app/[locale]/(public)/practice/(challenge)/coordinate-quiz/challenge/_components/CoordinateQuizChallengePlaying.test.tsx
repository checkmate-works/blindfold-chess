// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CoordinateQuizChallengePlaying } from './CoordinateQuizChallengePlaying';

vi.mock('@/i18n/use-safe-translations');
vi.mock('@/i18n/routing');
vi.mock('@/app/[locale]/_contexts/GamePreferencesContext', () => ({
  useGamePreferences: () => ({ preferences: { boardTheme: 'monotone' }, isLoaded: true }),
}));

describe('CoordinateQuizChallengePlaying board', () => {
  // With the starting position on the board, the 32 squares of ranks 1, 2, 7
  // and 8 can be answered from piece memory, so a ranked run never draws it,
  // whatever the player chose for training on this device.
  it('stays empty even when training is set to show the starting position', () => {
    localStorage.setItem(
      'coordinateQuiz_trainingBoard',
      JSON.stringify({ showStartingPosition: true })
    );

    const { container } = render(
      <CoordinateQuizChallengePlaying
        currentQuestion={{ targetSquare: 'e4', orientation: 'white' }}
        timeRemaining={30}
        timeLimit={30}
        timeElapsed={0}
        correctAnswers={0}
        wrongAnswers={0}
        lastClickedSquare={null}
        showFeedback={false}
        isCorrect={false}
        onSquareClick={() => {}}
        countdown={null}
        remainingLives={3}
        maxLives={3}
        onQuitRequest={() => {}}
        showQuitModal={false}
        onQuitConfirm={() => {}}
        onQuitCancel={() => {}}
      />
    );

    expect(screen.getAllByRole('button', { name: /^[a-h][1-8]$/ })).toHaveLength(64);
    expect(container.querySelectorAll('[data-starting-piece]')).toHaveLength(0);
    expect(screen.queryByRole('switch', { name: 'showStartingPosition' })).toBeNull();
  });
});
