import { describe, expect, it } from 'vitest';

import {
  MONTHLY_SUPPORT_TIERS,
  ONE_TIME_SUPPORT_LOOKUP_KEY,
  isMonthlySupportTier,
  monthlySupportLookupKey,
} from './support-options';

describe('MONTHLY_SUPPORT_TIERS', () => {
  it('offers $1, $5, $10 and $50 a month, in ascending order', () => {
    expect(MONTHLY_SUPPORT_TIERS).toEqual([1, 5, 10, 50]);
  });
});

describe('isMonthlySupportTier', () => {
  it.each(MONTHLY_SUPPORT_TIERS)('accepts the offered tier %d', (tier) => {
    expect(isMonthlySupportTier(tier)).toBe(true);
  });

  it.each([0, 2, 100, -5, 5.5, Number.NaN, '5', null, undefined, {}])(
    'rejects %p, which is not an offered tier',
    (value) => {
      expect(isMonthlySupportTier(value)).toBe(false);
    }
  );
});

describe('Stripe Price lookup keys', () => {
  // These strings must match the lookup keys set on the Prices in the Stripe
  // dashboard. Changing one here without changing it there breaks Checkout.
  it.each([
    [1, 'support_monthly_usd_1'],
    [5, 'support_monthly_usd_5'],
    [10, 'support_monthly_usd_10'],
    [50, 'support_monthly_usd_50'],
  ] as const)('names the $%d monthly Price %s', (tier, key) => {
    expect(monthlySupportLookupKey(tier)).toBe(key);
  });

  it('names the one-time Price support_one_time_usd', () => {
    expect(ONE_TIME_SUPPORT_LOOKUP_KEY).toBe('support_one_time_usd');
  });
});
