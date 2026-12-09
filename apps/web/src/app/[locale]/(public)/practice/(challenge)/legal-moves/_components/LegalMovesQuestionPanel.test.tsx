// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LegalMovesQuestionPanel } from './LegalMovesQuestionPanel';

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/app/_components/chess/ChessPiece', () => ({
  ChessPiece: ({ type }: { type: string }) => <span>piece:{type}</span>,
}));

const QUESTION = { piece: 'n', from: 'g1', to: 'f3' } as const;

function renderPanel(countdown: number | null) {
  return render(
    <LegalMovesQuestionPanel
      currentQuestion={QUESTION as never}
      lastAnswer={null}
      onAnswer={() => {}}
      getQuestion={(from, to) => `${from}-${to}`}
      disabled={countdown !== null}
      countdown={countdown}
    />
  );
}

// The first question is already chosen while "3 · 2 · 1" runs. The count
// stands in its place instead of a veil over it, so the question must not be
// in the document at all until the count ends.
describe('LegalMovesQuestionPanel countdown', () => {
  it('shows the count and leaves the question out while counting down', () => {
    renderPanel(2);

    expect(screen.getByTestId('countdown').textContent).toBe('2');
    expect(screen.queryByText('g1-f3')).toBeNull();
    expect(screen.queryByText('piece:n')).toBeNull();
  });

  it('says START! on the last beat', () => {
    renderPanel(0);

    expect(screen.getByTestId('countdown').textContent).toBe('START!');
  });

  it('shows the question once the count is over', () => {
    renderPanel(null);

    expect(screen.queryByTestId('countdown')).toBeNull();
    expect(screen.queryByText('g1-f3')).not.toBeNull();
  });
});
