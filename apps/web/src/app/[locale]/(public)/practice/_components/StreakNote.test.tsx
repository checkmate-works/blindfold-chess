import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { StreakNote } from './StreakNote';

const mockGetStreakNote = vi.fn();

vi.mock('@/app/[locale]/_actions/getStreakNote', () => ({
  getStreakNote: (...args: unknown[]) => mockGetStreakNote(...args),
}));

vi.mock('@blindfold-chess/features/streak', async (importActual) => ({
  ...(await importActual<typeof import('@blindfold-chess/features/streak')>()),
  currentTimeZone: () => 'Asia/Tokyo',
}));

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: () => (key: string, values?: { days: number }) =>
    key === 'note' ? `${values?.days}-day streak` : key,
}));

vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));

describe('StreakNote', () => {
  it("asks for the streak in the device's time zone", async () => {
    mockGetStreakNote.mockResolvedValue({ current: 3, longest: 3 });
    render(<StreakNote />);

    await screen.findByText(/3-day streak/);
    expect(mockGetStreakNote).toHaveBeenCalledWith('Asia/Tokyo');
  });

  it.each([
    ['a member who turned the streak off', null],
    ['no run yet', { current: 0, longest: 4 }],
    ['a single day', { current: 1, longest: 4 }],
  ])('shows nothing for %s', async (_case, streak) => {
    mockGetStreakNote.mockResolvedValue(streak);
    const { container } = render(<StreakNote />);

    await waitFor(() => expect(mockGetStreakNote).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('shows nothing when the streak cannot be read', async () => {
    mockGetStreakNote.mockRejectedValue(new Error('network'));
    const { container } = render(<StreakNote />);

    await waitFor(() => expect(mockGetStreakNote).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
