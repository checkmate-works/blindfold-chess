import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { StreakButton } from './StreakButton';

vi.mock('next/dynamic', () => ({
  __esModule: true,
  default: () => {
    const Stub = ({ isOpen }: { isOpen: boolean }) =>
      isOpen ? <div role="dialog" aria-label="app invitation" /> : null;
    return Stub;
  },
}));

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: () => (key: string) => key,
}));

describe('StreakButton', () => {
  it('opens the app invitation from a tap on the words, not only the flame', () => {
    render(<StreakButton>3-day streak</StreakButton>);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByText('3-day streak'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('is named by its visible words first, so voice control can press it by them', () => {
    render(<StreakButton>3-day streak</StreakButton>);

    expect(screen.getByRole('button').textContent).toMatch(/^3-day streak/);
    expect(screen.getByRole('button', { name: /^3-day streak/ })).toHaveAttribute(
      'aria-haspopup',
      'dialog'
    );
  });
});
