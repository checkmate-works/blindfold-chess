// @vitest-environment jsdom
import type { ReactNode } from 'react';

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BoardSymmetryQuestionPanel } from './BoardSymmetryQuestionPanel';

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/app/[locale]/_components/CoordinateInput', () => ({
  CoordinateInput: () => null,
}));

// The barrel also exports link components that need Next's router.
vi.mock('@/app/[locale]/_components', () => ({
  SectionTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

const PROBLEM = { square: 'c3', type: 'horizontal' } as const;

function renderPanel(countdown: number | null) {
  return render(
    <BoardSymmetryQuestionPanel
      problem={PROBLEM as never}
      selectedFile={null}
      selectedRank={null}
      isCorrect={null}
      onFileToggle={() => {}}
      onRankToggle={() => {}}
      onBackspace={() => {}}
      inputLocked={countdown !== null}
      countdown={countdown}
    />
  );
}

// The square is named twice — in the sentence and in `square → ?` — so both
// must stay out of the document while "3 · 2 · 1" runs.
describe('BoardSymmetryQuestionPanel countdown', () => {
  it('shows the count and names no square while counting down', () => {
    renderPanel(3);

    expect(screen.getByTestId('countdown').textContent).toBe('3');
    expect(screen.queryByText('c3')).toBeNull();
    expect(screen.queryByText('question')).toBeNull();
  });

  it('shows the question once the count is over', () => {
    renderPanel(null);

    expect(screen.queryByTestId('countdown')).toBeNull();
    expect(screen.queryByText('question')).not.toBeNull();
  });
});
