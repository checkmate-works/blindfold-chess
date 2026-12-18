// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CoordinateQuizTrainingPlaying } from './CoordinateQuizTrainingPlaying';

vi.mock('@/i18n/use-safe-translations');
vi.mock('@/i18n/routing');
vi.mock('@/app/[locale]/_contexts/GamePreferencesContext', () => ({
  useGamePreferences: () => ({ preferences: { boardTheme: 'monotone' }, isLoaded: true }),
}));

function renderPlaying(overrides: Partial<Parameters<typeof CoordinateQuizTrainingPlaying>[0]>) {
  return render(
    <CoordinateQuizTrainingPlaying
      locale="ja"
      boardOrientation="white"
      currentQuestion={{ targetSquare: 'e4', orientation: 'white' }}
      correctAnswers={3}
      wrongAnswers={0}
      lastClickedSquare={null}
      showFeedback={false}
      isCorrect={false}
      onSquareClick={() => {}}
      onEndTraining={() => {}}
      showStartingPosition={false}
      onShowStartingPositionChange={() => {}}
      {...overrides}
    />
  );
}

describe('CoordinateQuizTrainingPlaying starting position switch', () => {
  it('shows an empty board and an unchecked switch while off', () => {
    const { container } = renderPlaying({});

    expect(container.querySelectorAll('[data-starting-piece]')).toHaveLength(0);
    expect(
      screen.getByRole('switch', { name: 'showStartingPosition' }).getAttribute('aria-checked')
    ).toBe('false');
  });

  it('shows the pieces and a checked switch while on', () => {
    const { container } = renderPlaying({ showStartingPosition: true });

    expect(container.querySelectorAll('[data-starting-piece]')).toHaveLength(32);
    expect(
      screen.getByRole('switch', { name: 'showStartingPosition' }).getAttribute('aria-checked')
    ).toBe('true');
  });

  it('asks for the other state when the switch is pressed', () => {
    const onShowStartingPositionChange = vi.fn();
    renderPlaying({ showStartingPosition: false, onShowStartingPositionChange });

    fireEvent.click(screen.getByRole('switch', { name: 'showStartingPosition' }));

    expect(onShowStartingPositionChange).toHaveBeenCalledWith(true);
  });

  it('puts the switch under the board and above the score', () => {
    renderPlaying({ correctAnswers: 7 });

    const toggle = screen.getByRole('switch', { name: 'showStartingPosition' });
    const lastSquare = screen.getByRole('button', { name: 'h1' });
    const score = screen.getByText('7');

    expect(
      lastSquare.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(toggle.compareDocumentPosition(score) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the target coordinate in front of the pieces', () => {
    renderPlaying({ showStartingPosition: true });

    // Later in the DOM and positioned, so it paints over the squares' pieces.
    const target = screen.getByText('e4');
    const lastSquare = screen.getByRole('button', { name: 'h1' });
    expect(
      lastSquare.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
});
