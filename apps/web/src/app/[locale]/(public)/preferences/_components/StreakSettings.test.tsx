import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StreakSettings } from './StreakSettings';

const mockGetStreakSettings = vi.fn();
const mockSetStreakDisplay = vi.fn();

vi.mock('../_actions', () => ({
  getStreakSettings: (...args: unknown[]) => mockGetStreakSettings(...args),
  setStreakDisplay: (...args: unknown[]) => mockSetStreakDisplay(...args),
}));

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: () => (key: string, values?: { time: string }) =>
    values ? `${key}:${values.time}` : key,
}));

vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

describe('StreakSettings', () => {
  beforeEach(() => {
    mockSetStreakDisplay.mockResolvedValue(undefined);
  });

  it('shows no switch until the settings arrive', () => {
    mockGetStreakSettings.mockReturnValue(new Promise(() => {}));
    render(<StreakSettings />);

    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('turns the display off and saves it', async () => {
    mockGetStreakSettings.mockResolvedValue({
      displayEnabled: true,
      reminderEnabled: false,
      reminderTime: null,
    });
    render(<StreakSettings />);

    const toggle = await screen.findByRole('switch');
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-checked')).toBe('false');
    await waitFor(() => expect(mockSetStreakDisplay).toHaveBeenCalledWith(false));
  });

  it('says where the reminder is set, with its time when it is on', async () => {
    mockGetStreakSettings.mockResolvedValue({
      displayEnabled: true,
      reminderEnabled: true,
      reminderTime: '20:00',
    });
    render(<StreakSettings />);

    expect(await screen.findByText('streak.reminderOnInApp:20:00')).toBeDefined();
    // The reminder has no switch on the web: only the app can receive it.
    expect(screen.getAllByRole('switch')).toHaveLength(1);
  });

  it('says the reminder is off when it is', async () => {
    mockGetStreakSettings.mockResolvedValue({
      displayEnabled: false,
      reminderEnabled: false,
      reminderTime: '07:30',
    });
    render(<StreakSettings />);

    expect(await screen.findByText('streak.reminderOffInApp')).toBeDefined();
  });
});
