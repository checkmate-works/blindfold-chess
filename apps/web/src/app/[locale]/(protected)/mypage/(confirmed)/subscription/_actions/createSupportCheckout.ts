'use server';

import { redirect } from 'next/navigation';

import { SITE_URL } from '@/config';
import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';
import type Stripe from 'stripe';

import type { AuthGuardError } from '@/lib/auth';
import { authenticateAndGuard } from '@/lib/auth';
import { getStripe, resolvePriceIdByLookupKey } from '@/lib/billing/stripe';
import { getOrCreateStripeCustomerId } from '@/lib/billing/stripe-customer';
import { hasBillingSubscriptionUncached } from '@/lib/billing/subscription';
import type { SupportChoice } from '@/lib/billing/support-options';
import {
  MONTHLY_SUPPORT_LOOKUP_KEY,
  ONE_TIME_SUPPORT_LOOKUP_KEY,
  isMonthlySupportAmount,
} from '@/lib/billing/support-options';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { captureError } from '@/lib/sentry/capture-error';

type SupportCheckoutError = {
  error: AuthGuardError | 'invalidChoice' | 'alreadySubscribed' | 'sessionCreationFailed';
};

/**
 * Re-checks the choice at runtime. Server Action arguments are whatever the
 * POST body says; the `SupportChoice` type is only a promise the client made.
 */
function parseSupportChoice(value: unknown): SupportChoice | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const choice = value as { kind?: unknown; amountUsd?: unknown };
  if (choice.kind === 'oneTime') {
    return { kind: 'oneTime' };
  }
  if (choice.kind === 'monthly' && isMonthlySupportAmount(choice.amountUsd)) {
    return { kind: 'monthly', amountUsd: choice.amountUsd };
  }
  return null;
}

/**
 * Starts a Stripe Checkout session for monthly or one-time support.
 *
 * ## Sign-in is required, for one-time support too
 * Guarded by `authenticateAndGuard` (auth + ban + per-user rate limit) rather
 * than by the `(protected)` layout: the support page is public, and a Server
 * Action is a POST endpoint that no layout renders around. A guest checkout
 * was rejected: a public form that takes small card payments is a standard
 * target for card testing, where stolen card numbers are tried in bulk.
 * Requiring an account puts every attempt behind the ban check and a per-user
 * rate limit, and ties every payment to the user's Stripe customer. Monthly
 * and one-time share one rate-limit budget.
 *
 * ## Monthly support refuses a second subscription; one-time never does
 * A monthly choice is refused with `alreadySubscribed` when the user already
 * has a subscription Stripe is still billing -- active, trialing, or past_due.
 * `past_due` counts even though it is not shown as current support: Stripe
 * keeps retrying that charge, and a retry that succeeds alongside a new
 * subscription bills twice. The refused user is sent to the subscription
 * page, which shows a past_due row. Stripe does not stop one customer from
 * subscribing twice, so without this check a stale tab, a double submit, or
 * a direct POST opens a second subscription and bills the user twice; a
 * supporter who wants a different amount changes the quantity in the
 * customer portal instead. The check reads the database directly rather than through
 * the cached `hasActiveSubscription`: the cache lags a fresh purchase by up
 * to a minute and answers `false` on failure, and a payment decision can
 * afford neither. If the check itself fails, the Checkout is refused -- better
 * a retry than a charge that should not have happened.
 *
 * One-time support skips the check: paying once, or several times, is not a
 * duplicate of anything, and a monthly supporter -- past_due included -- may
 * also pay once.
 *
 * ## Why `submit_type` is left at Stripe's default
 * Stripe offers `submit_type: 'donate'`, which labels the button "Donate".
 * It is deliberately not used. Stripe ties donations to charitable purposes,
 * and in Japan an individual does not take donations; what this site asks
 * for is an optional payment towards a service it already provides.
 *
 * ## Where the user comes back
 * `success_url` is the Checkout return route for both kinds; it sends a
 * monthly supporter to the subscription page and a one-time supporter to the
 * support page's thank-you state. `cancel_url` is the support page.
 */
export async function createSupportCheckout(
  locale: string,
  choice: SupportChoice
): Promise<SupportCheckoutError> {
  assertSupportedLocale(locale);

  const guard = await authenticateAndGuard(RATE_LIMITS.createCheckoutSession);
  if ('error' in guard) {
    return { error: guard.error };
  }
  const { user } = guard;

  const validChoice = parseSupportChoice(choice);
  if (!validChoice) {
    return { error: 'invalidChoice' as const };
  }

  if (validChoice.kind === 'monthly') {
    try {
      if (await hasBillingSubscriptionUncached(user.id)) {
        return { error: 'alreadySubscribed' as const };
      }
    } catch (error) {
      captureError(error, '[createSupportCheckout] failed to check for an existing subscription');
      return { error: 'sessionCreationFailed' as const };
    }
  }

  let stripeCustomerId: string;
  try {
    stripeCustomerId = await getOrCreateStripeCustomerId(user.id, user.email);
  } catch (error) {
    captureError(error, '[createSupportCheckout] failed to resolve Stripe customer');
    return { error: 'sessionCreationFailed' as const };
  }

  const lookupKey =
    validChoice.kind === 'monthly' ? MONTHLY_SUPPORT_LOOKUP_KEY : ONE_TIME_SUPPORT_LOOKUP_KEY;
  let priceId: string;
  try {
    priceId = await resolvePriceIdByLookupKey(lookupKey);
  } catch (error) {
    captureError(error, '[createSupportCheckout] failed to resolve the Stripe Price');
    return { error: 'sessionCreationFailed' as const };
  }

  // `{CHECKOUT_SESSION_ID}` is a literal Stripe substitutes on redirect. The
  // return route mirrors a subscription before the user reaches the
  // subscription page, so they cannot land ahead of the webhook. Monthly
  // support is the $1 Price taken `amountUsd` times; one-time support is one
  // pay-what-you-want Price, which Stripe allows only at quantity 1.
  const sharedParams = {
    customer: stripeCustomerId,
    line_items: [
      { price: priceId, quantity: validChoice.kind === 'monthly' ? validChoice.amountUsd : 1 },
    ],
    success_url: `${SITE_URL}/api/stripe/checkout/return?locale=${locale}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}/${locale}/support`,
  } satisfies Stripe.Checkout.SessionCreateParams;

  let session: Stripe.Response<Stripe.Checkout.Session>;
  try {
    session = await getStripe().checkout.sessions.create(
      validChoice.kind === 'monthly'
        ? {
            ...sharedParams,
            mode: 'subscription',
            subscription_data: { metadata: { supabaseUserId: user.id } },
          }
        : {
            ...sharedParams,
            mode: 'payment',
            payment_intent_data: { metadata: { supabaseUserId: user.id } },
          }
    );
  } catch (error) {
    captureError(error, '[createSupportCheckout] Stripe checkout session creation failed');
    return { error: 'sessionCreationFailed' as const };
  }

  if (!session.url) {
    return { error: 'sessionCreationFailed' as const };
  }

  redirect(session.url);
}
