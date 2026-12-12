import { describe, expect, it } from 'vitest';

import {
  MAX_MONTHLY_SUPPORT_USD,
  MIN_MONTHLY_SUPPORT_USD,
  MONTHLY_SUPPORT_LOOKUP_KEY,
  MONTHLY_SUPPORT_PRESETS,
  ONE_TIME_SUPPORT_LOOKUP_KEY,
  formatSupportAmount,
  isMonthlySupportAmount,
} from './support-options';

describe('MONTHLY_SUPPORT_PRESETS', () => {
  it('offers $1, $5, $10 and $50 a month, in ascending order', () => {
    expect(MONTHLY_SUPPORT_PRESETS).toEqual([1, 5, 10, 50]);
  });

  it.each(MONTHLY_SUPPORT_PRESETS)(
    'offers only amounts the action accepts, such as $%d',
    (preset) => {
      expect(isMonthlySupportAmount(preset)).toBe(true);
    }
  );
});

describe('isMonthlySupportAmount', () => {
  it.each([MIN_MONTHLY_SUPPORT_USD, 7, 123, MAX_MONTHLY_SUPPORT_USD])(
    'accepts the whole-dollar amount %d',
    (amount) => {
      expect(isMonthlySupportAmount(amount)).toBe(true);
    }
  );

  it.each([
    0,
    -5,
    MAX_MONTHLY_SUPPORT_USD + 1,
    5.5,
    Number.NaN,
    Infinity,
    '5',
    null,
    undefined,
    {},
  ])('rejects %p, which is not a whole-dollar amount from $1 to $500', (value) => {
    expect(isMonthlySupportAmount(value)).toBe(false);
  });

  it('allows $1 to $500 a month', () => {
    expect([MIN_MONTHLY_SUPPORT_USD, MAX_MONTHLY_SUPPORT_USD]).toEqual([1, 500]);
  });
});

describe('Stripe Price lookup keys', () => {
  // These strings must match the lookup keys set on the Prices in the Stripe
  // dashboard. Changing one here without changing it there breaks Checkout.
  it('names the $1 monthly Price support_monthly_usd', () => {
    expect(MONTHLY_SUPPORT_LOOKUP_KEY).toBe('support_monthly_usd');
  });

  it('names the one-time Price support_one_time_usd', () => {
    expect(ONE_TIME_SUPPORT_LOOKUP_KEY).toBe('support_one_time_usd');
  });
});

describe('formatSupportAmount', () => {
  it.each([
    [700, 'usd', '$7'],
    [50000, 'usd', '$500'],
    [750, 'usd', '$7.50'],
    [1200, 'eur', '12.00 EUR'],
  ])('writes %d minor units of %s as %s', (amountMinor, currency, expected) => {
    expect(formatSupportAmount(amountMinor, currency)).toBe(expected);
  });
});
