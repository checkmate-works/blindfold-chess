import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { captureError } from '@/lib/sentry/capture-error';

import { createSupportCheckout } from '@/app/[locale]/(protected)/mypage/(confirmed)/subscription/_actions/createSupportCheckout';

import { SupportOptions } from './SupportOptions';

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/lib/sentry/capture-error');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  // Only Next's own redirect errors are rethrown in production; the
  // failures these tests drive are not those, so it lets them through.
  unstable_rethrow: vi.fn(),
}));

vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, isLoading: false }),
}));

vi.mock(
  '@/app/[locale]/(protected)/mypage/(confirmed)/subscription/_actions/createSupportCheckout',
  () => ({ createSupportCheckout: vi.fn() })
);

vi.mock('../_actions/getCurrentUserSupportStatus', () => ({
  getCurrentUserSupportStatus: vi.fn(async () => ({ isMonthlySupporter: false })),
}));

function monthlyCard() {
  return screen.getByRole('region', { name: 'monthly.heading' });
}

function oneTimeCard() {
  return screen.getByRole('region', { name: 'oneTime.heading' });
}

describe('SupportOptions when Checkout does not start', () => {
  beforeEach(() => {
    vi.mocked(createSupportCheckout).mockResolvedValue({ error: 'sessionCreationFailed' });
  });

  it('shows the generic failure under the pressed card only, and reports it', async () => {
    render(<SupportOptions locale="en" />);

    await act(async () => {
      fireEvent.click(within(oneTimeCard()).getByRole('button', { name: 'oneTime.button' }));
    });

    expect(await within(oneTimeCard()).findByRole('alert')).toHaveTextContent('error.generic');
    expect(within(monthlyCard()).queryByRole('alert')).not.toBeInTheDocument();
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it('shows the rate-limit wording without reporting it to Sentry', async () => {
    vi.mocked(createSupportCheckout).mockResolvedValue({ error: 'rateLimited' });
    render(<SupportOptions locale="en" />);

    await act(async () => {
      fireEvent.click(within(monthlyCard()).getByRole('button', { name: 'monthly.start' }));
    });

    expect(await within(monthlyCard()).findByRole('alert')).toHaveTextContent('error.rateLimited');
    expect(within(oneTimeCard()).queryByRole('alert')).not.toBeInTheDocument();
    expect(captureError).not.toHaveBeenCalled();
  });

  it('shows the generic failure when the action call itself rejects', async () => {
    vi.mocked(createSupportCheckout).mockRejectedValue(new Error('network down'));
    render(<SupportOptions locale="en" />);

    await act(async () => {
      fireEvent.click(within(monthlyCard()).getByRole('button', { name: 'monthly.start' }));
    });

    expect(await within(monthlyCard()).findByRole('alert')).toHaveTextContent('error.generic');
  });

  it('clears the failure when a button is pressed again', async () => {
    render(<SupportOptions locale="en" />);
    await act(async () => {
      fireEvent.click(within(oneTimeCard()).getByRole('button', { name: 'oneTime.button' }));
    });
    await within(oneTimeCard()).findByRole('alert');

    // A press that is still in flight: the old failure must already be gone.
    vi.mocked(createSupportCheckout).mockReturnValue(new Promise(() => {}));
    await act(async () => {
      fireEvent.click(within(oneTimeCard()).getByRole('button', { name: 'oneTime.button' }));
    });

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});

describe('SupportOptions monthly amount', () => {
  beforeEach(() => {
    vi.mocked(createSupportCheckout).mockReset();
    vi.mocked(createSupportCheckout).mockReturnValue(new Promise(() => {}));
  });

  function amountField() {
    return within(monthlyCard()).getByRole('textbox', { name: 'monthly.customLabel' });
  }

  function startButton() {
    return within(monthlyCard()).getByRole('button', { name: /^monthly\.(start|heading)$/ });
  }

  it('starts with $5 chosen, in the preset and in the field', () => {
    render(<SupportOptions locale="en" />);

    expect(within(monthlyCard()).getByRole('radio', { name: /^\$5(?!\d)/ })).toBeChecked();
    expect(amountField()).toHaveValue('5');
  });

  it('sends a typed amount that is not a preset as the monthly amount', async () => {
    render(<SupportOptions locale="en" />);

    fireEvent.change(amountField(), { target: { value: '7' } });
    expect(within(monthlyCard()).queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(startButton());
    });

    expect(createSupportCheckout).toHaveBeenCalledWith('en', { kind: 'monthly', amountUsd: 7 });
  });

  it('writes a pressed preset into the field', () => {
    render(<SupportOptions locale="en" />);

    fireEvent.click(within(monthlyCard()).getByRole('radio', { name: /^\$50(?!\d)/ }));

    expect(amountField()).toHaveValue('50');
  });

  it.each(['0', '501', '7.5', '1e2', 'abc', ''])(
    'disables the start button for %p, which is not a whole amount from $1 to $500',
    (value) => {
      render(<SupportOptions locale="en" />);

      fireEvent.change(amountField(), { target: { value } });

      expect(startButton()).toBeDisabled();
      expect(amountField()).toHaveAttribute('aria-invalid', value === '' ? 'false' : 'true');
    }
  );
});
