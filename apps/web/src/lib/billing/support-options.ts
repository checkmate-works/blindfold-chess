/**
 * The ways a user can support the site, and the Stripe lookup keys that name
 * the Price behind each one.
 *
 * Support buys nothing: no feature, limit or badge depends on whether, how
 * much, or how often someone has paid. These values only choose which Stripe
 * Price a Checkout session charges, and how many times.
 *
 * This module must stay free of `server-only` and of the Stripe SDK: the
 * support page is a Client Component that renders the same amount choices and
 * hands a {@link SupportChoice} to the Checkout Server Action.
 *
 * ## Why monthly support is one $1 Price times a quantity
 * Monthly support is any whole number of dollars a month, entered on the
 * support page, and Stripe bills it as a single recurring $1 Price with that
 * number as the subscription's quantity. The quantity is what lets a
 * supporter change their amount themselves later: the Stripe customer
 * portal's "update quantities" option edits it, with no screen of our own.
 * Three alternatives were rejected:
 * - Stripe's pay-what-you-want Prices (`custom_unit_amount`) cannot be used
 *   for recurring billing at all.
 * - Inline `price_data` with the entered amount creates a new Price per
 *   Checkout, and the portal can switch a subscription only between the
 *   Prices listed in its catalog, so changing the amount would mean
 *   cancelling and subscribing again.
 * - A fixed set of tier Prices ($1, $5, $10, $50) was the first version. It
 *   worked with the portal's plan switching but offered only four amounts,
 *   where GitHub Sponsors-style support lets the supporter pick any amount.
 *
 * The cost is that the amount is a whole number of dollars: a quantity
 * cannot be fractional. A subscription created on the old $1 tier Price is a
 * quantity of 1 on the same Price, so it carries over unchanged.
 *
 * The Prices are found by lookup key rather than by Price ID. A Price ID in an
 * environment variable is a value to set per environment that silently
 * differs between test and live mode; a lookup key is the same string
 * everywhere and is attached to the right Price once in the Stripe dashboard.
 */

/**
 * The amounts the support page offers as one-press choices, in whole US
 * dollars per month. Any other amount in the allowed range can be typed in.
 */
export const MONTHLY_SUPPORT_PRESETS = [1, 5, 10, 50] as const;

/** The smallest monthly amount, in whole US dollars. */
export const MIN_MONTHLY_SUPPORT_USD = 1;

/**
 * The largest monthly amount, in whole US dollars. It bounds what a
 * mistyped amount (an extra zero) can bill every month before the supporter
 * notices, and the customer portal's quantity limit is set to the same
 * number. One-time support has no maximum of its own (the Stripe Price sets
 * only a minimum): a mistake there is charged once, and a supporter who wants
 * to give a larger sum in one go is not turned away.
 */
export const MAX_MONTHLY_SUPPORT_USD = 500;

/**
 * What the user picked on the support page. Monthly support carries its
 * amount in whole US dollars; one-time support carries none, because the
 * user enters it on Stripe's own Checkout page.
 */
export type SupportChoice = { kind: 'monthly'; amountUsd: number } | { kind: 'oneTime' };

/**
 * Whether a value is an allowed monthly amount: a whole number of US dollars
 * from {@link MIN_MONTHLY_SUPPORT_USD} to {@link MAX_MONTHLY_SUPPORT_USD}.
 * Server Action arguments arrive from the client and are not checked by
 * TypeScript at runtime, so the action validates the amount with this before
 * it becomes a Stripe quantity.
 */
export function isMonthlySupportAmount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_MONTHLY_SUPPORT_USD &&
    value <= MAX_MONTHLY_SUPPORT_USD
  );
}

/**
 * The Stripe Price lookup key for monthly support: a recurring USD Price of
 * $1.00 a month, which a subscription takes as many times as the supporter's
 * amount. The format is pinned by a test because changing it silently breaks
 * Checkout until the dashboard is edited to match.
 */
export const MONTHLY_SUPPORT_LOOKUP_KEY = 'support_monthly_usd';

/**
 * The Stripe Price lookup key for one-time support.
 *
 * It names a single one-off Price with `custom_unit_amount`, so Stripe's
 * Checkout page asks the user for the amount. That is the pay-what-you-want
 * flow Stripe documents, and it leaves no amount input, validation or
 * currency handling on this side. Building our own amount buttons and sending
 * inline `price_data` was rejected: it needs a Product ID in configuration and
 * server-side amount validation, for no gain over Stripe's screen.
 */
export const ONE_TIME_SUPPORT_LOOKUP_KEY = 'support_one_time_usd';

/**
 * A subscription's per-period amount as the support pages write money: `$7`
 * for whole dollars and `$7.50` otherwise, the same in every locale, because
 * support is charged in US dollars whatever the visitor's language and the
 * support page writes its amounts this way. A currency other than USD (none
 * is sold today) falls back to the amount and the uppercase code, `12.00 EUR`,
 * rather than guessing a symbol.
 *
 * @param amountMinor - The amount in the currency's smallest unit (cents)
 * @param currency - Stripe's lowercase ISO currency code
 */
export function formatSupportAmount(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  const digits = Number.isInteger(major) ? major.toString() : major.toFixed(2);
  return currency === 'usd' ? `$${digits}` : `${major.toFixed(2)} ${currency.toUpperCase()}`;
}
