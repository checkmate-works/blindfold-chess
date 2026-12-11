import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Subscription } from '@/lib/db';

import { SubscriptionStatus } from './SubscriptionStatus';

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: () => (key: string, values?: Record<string, string>) => {
    if (values) {
      return Object.entries(values).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), key);
    }
    return key;
  },
}));

vi.mock('@sentry/nextjs');

vi.mock('../_actions/createPortalSession', () => ({
  createPortalSession: vi.fn(),
}));

function buildSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 'sub-1',
    userId: 'user-1',
    stripeSubscriptionId: 'stripe_sub_1',
    stripePriceId: 'price_1',
    amountMinor: 700,
    currency: 'usd',
    status: 'active',
    cancelAt: null,
    currentPeriodStart: new Date('2026-04-01T00:00:00Z'),
    currentPeriodEnd: new Date('2026-05-01T00:00:00Z'),
    createdAt: new Date('2026-03-01T00:00:00Z'),
    updatedAt: new Date('2026-04-01T00:00:00Z'),
    ...overrides,
  };
}

describe('SubscriptionStatus', () => {
  describe('active subscription (not canceling)', () => {
    it('should show "Next billing date" with the date', () => {
      const subscription = buildSubscription();
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.getByText('nextBilling')).toBeInTheDocument();
      expect(screen.getByText('statusActive')).toBeInTheDocument();
    });

    it('should NOT show canceling note', () => {
      const subscription = buildSubscription();
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.queryByText('cancelingNote')).not.toBeInTheDocument();
    });

    it('should display the formatted period end date', () => {
      const subscription = buildSubscription();
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      const formattedDate = new Date('2026-05-01T00:00:00Z').toLocaleDateString('en');
      expect(screen.getByText(formattedDate)).toBeInTheDocument();
    });
  });

  describe('canceling subscription (cancelAt is set)', () => {
    it('should NOT show "Next billing date"', () => {
      const subscription = buildSubscription({ cancelAt: new Date('2026-05-01T00:00:00Z') });
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.queryByText('nextBilling')).not.toBeInTheDocument();
    });

    it('should show canceling note', () => {
      const subscription = buildSubscription({ cancelAt: new Date('2026-05-01T00:00:00Z') });
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.getByText('cancelingNote')).toBeInTheDocument();
    });

    it('should show the date monthly support ends', () => {
      const subscription = buildSubscription({ cancelAt: new Date('2026-05-01T00:00:00Z') });
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      const formattedDate = new Date('2026-05-01T00:00:00Z').toLocaleDateString('en');
      const expectedText = `endsOn`.replace('{date}', formattedDate);
      expect(screen.getByText(expectedText)).toBeInTheDocument();
    });

    it('should show "Canceling" status badge', () => {
      const subscription = buildSubscription({ cancelAt: new Date('2026-05-01T00:00:00Z') });
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.getByText('statusCanceling')).toBeInTheDocument();
    });
  });

  describe('cancelAt in the past (stale cancellation)', () => {
    it('should still show "Canceling" status even when cancelAt is in the past', () => {
      // When cancelAt is a past date, the subscription was previously set to cancel
      // but hasn't been cleaned up yet. The UI treats any non-null cancelAt as "canceling".
      const subscription = buildSubscription({ cancelAt: new Date('2020-01-01T00:00:00Z') });
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.getByText('statusCanceling')).toBeInTheDocument();
    });

    it('should show cancelingNote when cancelAt is in the past', () => {
      const subscription = buildSubscription({ cancelAt: new Date('2020-01-01T00:00:00Z') });
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.getByText('cancelingNote')).toBeInTheDocument();
    });

    it('should NOT show nextBilling when cancelAt is in the past', () => {
      const subscription = buildSubscription({ cancelAt: new Date('2020-01-01T00:00:00Z') });
      render(<SubscriptionStatus subscription={subscription} locale="en" />);

      expect(screen.queryByText('nextBilling')).not.toBeInTheDocument();
    });
  });

  describe('statuses the shared predicate accepts and rejects', () => {
    it('should treat a trialing subscription as active', () => {
      render(
        <SubscriptionStatus subscription={buildSubscription({ status: 'trialing' })} locale="en" />
      );

      expect(screen.getByText('statusActive')).toBeInTheDocument();
    });

    it('should treat a past_due subscription as inactive', () => {
      render(
        <SubscriptionStatus subscription={buildSubscription({ status: 'past_due' })} locale="en" />
      );

      expect(screen.getByText('statusInactive')).toBeInTheDocument();
    });

    it('should show a terminated subscription as inactive, not canceling', () => {
      // This is the row both cancellation writers leave behind: status canceled
      // with cancelAt cleared, because nothing is scheduled any more.
      render(
        <SubscriptionStatus
          subscription={buildSubscription({ status: 'canceled', cancelAt: null })}
          locale="en"
        />
      );

      expect(screen.getByText('statusInactive')).toBeInTheDocument();
      expect(screen.queryByText('cancelingNote')).not.toBeInTheDocument();
    });
  });

  describe('no subscription', () => {
    it('should show the no-subscription state', () => {
      render(<SubscriptionStatus subscription={null} locale="en" />);

      expect(screen.getByText('noSubscription')).toBeInTheDocument();
      expect(screen.getByText('noSubscriptionDescription')).toBeInTheDocument();
    });

    it('should link to the support page', () => {
      render(<SubscriptionStatus subscription={null} locale="en" />);

      const link = screen.getByText('viewSupportOptions');
      expect(link).toBeInTheDocument();
      expect(link.closest('a')).toHaveAttribute('href', '/en/support');
    });

    it('should NOT show billing or canceling info', () => {
      render(<SubscriptionStatus subscription={null} locale="en" />);

      expect(screen.queryByText('nextBilling')).not.toBeInTheDocument();
      expect(screen.queryByText('cancelingNote')).not.toBeInTheDocument();
      expect(screen.queryByText('manageSupport')).not.toBeInTheDocument();
    });
  });

  describe('monthly amount', () => {
    it('shows the amount the subscription bills each month', () => {
      render(<SubscriptionStatus subscription={buildSubscription()} locale="en" />);

      expect(screen.getByText('monthlyAmount')).toBeInTheDocument();
      expect(screen.getByText('amountPerMonth')).toBeInTheDocument();
    });

    it('leaves the amount out for a row written before the amount was recorded', () => {
      render(
        <SubscriptionStatus
          subscription={buildSubscription({ amountMinor: null, currency: null })}
          locale="en"
        />
      );

      expect(screen.queryByText('monthlyAmount')).not.toBeInTheDocument();
      expect(screen.getByText('nextBilling')).toBeInTheDocument();
    });
  });
});
