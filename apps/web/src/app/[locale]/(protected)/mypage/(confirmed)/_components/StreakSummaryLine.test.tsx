import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { StreakSummaryLine } from './StreakSummaryLine';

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
    key === 'note' ? `${values?.days}-day streak` : `best ${values?.days} days`,
}));

vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));

describe('StreakSummaryLine', () => {
  it("asks for the streak in the device's time zone and shows both runs", async () => {
    mockGetStreakNote.mockResolvedValue({ current: 3, longest: 10 });
    render(<StreakSummaryLine />);

    await screen.findByText('3-day streak · best 10 days');
    expect(mockGetStreakNote).toHaveBeenCalledWith('Asia/Tokyo');
  });

  it('shows only the best run once the current one has ended', async () => {
    mockGetStreakNote.mockResolvedValue({ current: 0, longest: 5 });
    render(<StreakSummaryLine />);

    await screen.findByText('best 5 days');
  });

  it.each([
    ['turned off', null],
    ['too short', { current: 1, longest: 1 }],
  ])('shows nothing when the streak is %s', async (_label, streak) => {
    mockGetStreakNote.mockResolvedValue(streak);
    const { container } = render(<StreakSummaryLine />);

    await waitFor(() => expect(mockGetStreakNote).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing when the read fails', async () => {
    mockGetStreakNote.mockRejectedValue(new Error('network'));
    const { container } = render(<StreakSummaryLine />);

    await waitFor(() => expect(mockGetStreakNote).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
