/**
 * The ways a user can support the site, and the Stripe lookup keys that name
 * the Price behind each one.
 *
 * Support buys nothing: no feature, limit or badge depends on whether, how
 * much, or how often someone has paid. These values only choose which Stripe
 * Price a Checkout session charges.
 *
 * This module must stay free of `server-only` and of the Stripe SDK: the
 * support page is a Client Component that renders the same tier list and
 * hands a {@link SupportChoice} to the Checkout Server Action.
 *
 * ## Why monthly support is a fixed set of tiers
 * Each tier is its own recurring Stripe Price. A fixed Price is what lets a
 * supporter change their amount themselves through the Stripe customer
 * portal's "update plan" screen, and Stripe's pay-what-you-want Prices
 * (`custom_unit_amount`) cannot be used for recurring billing at all.
 * Inline `price_data` on the Checkout session was rejected for the same
 * reason: the portal cannot switch a subscription between ad-hoc prices.
 *
 * The Prices are found by lookup key rather than by Price ID. Keeping five
 * Price IDs in environment variables would mean five values to set, per
 * environment, that silently differ between test and live mode; a lookup key
 * is the same string everywhere and is attached to the right Price once in the
 * Stripe dashboard.
 */

/** Monthly support amounts, in whole US dollars per month. */
export const MONTHLY_SUPPORT_TIERS = [1, 5, 10, 50] as const;

export type MonthlySupportTier = (typeof MONTHLY_SUPPORT_TIERS)[number];

/**
 * What the user picked on the support page. One-time support carries no
 * amount: the user enters it on Stripe's own Checkout page.
 */
export type SupportChoice = { kind: 'monthly'; tier: MonthlySupportTier } | { kind: 'oneTime' };

/**
 * Narrows an untrusted value to one of {@link MONTHLY_SUPPORT_TIERS}. Server
 * Action arguments arrive from the client and are not checked by TypeScript
 * at runtime, so the action validates the tier with this before using it.
 */
export function isMonthlySupportTier(value: unknown): value is MonthlySupportTier {
  return (MONTHLY_SUPPORT_TIERS as readonly unknown[]).includes(value);
}

/**
 * The Stripe Price lookup key for a monthly tier, e.g. `support_monthly_usd_5`.
 * The Stripe dashboard must carry a recurring USD Price with exactly this key
 * for every tier; the format is pinned by a test because changing it silently
 * breaks Checkout until the dashboard is edited to match.
 */
export function monthlySupportLookupKey(tier: MonthlySupportTier): string {
  return `support_monthly_usd_${tier}`;
}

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
