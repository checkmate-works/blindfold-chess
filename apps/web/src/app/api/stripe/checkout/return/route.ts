import { NextResponse } from 'next/server';

import { DEFAULT_LOCALE } from '@/config';
import { isSupportedLocale } from '@/i18n/supported-locale';
import * as Sentry from '@sentry/nextjs';
import type Stripe from 'stripe';

import { authenticateAndGuardApi } from '@/lib/auth';
import { withReturnPath } from '@/lib/auth-return-path';
import { getStripe } from '@/lib/billing/stripe';
import { getStripeCustomerId } from '@/lib/billing/stripe-customer';
import { upsertSubscriptionMirror } from '@/lib/billing/stripe-webhook-handlers';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * Where Stripe Checkout sends the browser after payment (`success_url`).
 *
 * The subscription page used to be the `success_url` directly, and it reads
 * the mirror row from the database. Stripe redirects the browser the moment
 * payment completes and delivers `checkout.session.completed` separately, so
 * a user who arrived before the webhook saw "no active subscription" next to
 * a "your subscription is now active" banner. This route closes that gap: it
 * fetches the Checkout Session Stripe named in the URL, mirrors its
 * subscription itself, and only then sends the user on to the subscription
 * page. The webhook still arrives and writes the same
 * row (`upsertSubscriptionMirror` is shared), so nothing depends on this
 * route having run.
 *
 * ## Why the session's customer is checked against the signed-in user
 *
 * The session id comes from the URL. Anyone can put a session id there, and a
 * session id is not a secret -- it appears in the Stripe-hosted page's URL.
 * Without the check, a signed-in user who obtained someone else's session id
 * could have that subscription mirrored onto their own account. The route
 * therefore requires the session's `customer` to be the Stripe customer
 * recorded for the signed-in user, and answers 403 otherwise.
 *
 * ## Failure handling
 *
 * Every failure to talk to Stripe or to the database still redirects to the
 * subscription page rather than showing an error: the payment has happened,
 * and the webhook will mirror it within seconds. The `toast=subscription_started`
 * toast is raised only when this route has confirmed a completed session with a
 * subscription, so a user who lands without that sees the page's own state
 * rather than a claim the page cannot yet back up.
 *
 * ## One-time support
 *
 * A one-time support Checkout (`mode: 'payment'`) comes back through the same
 * route, because the Checkout action uses one `success_url` for both kinds.
 * Once the ownership check has passed, a completed and paid session goes to
 * the support page with `status=thanks`; anything else (still processing, or
 * not completed) goes to the plain support page, so the thank-you is shown
 * only for a payment Stripe has confirmed. Nothing is mirrored for a one-time
 * payment: the app keeps no record of it, because no feature reads one --
 * Stripe is the ledger. Requests that never reach the session (signed out, no
 * or malformed session id, Stripe unreachable) still go to the subscription
 * page, as the route cannot tell which kind of Checkout they came from.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const localeParam = searchParams.get('locale');
  const locale = localeParam && isSupportedLocale(localeParam) ? localeParam : DEFAULT_LOCALE;
  const subscriptionPagePath = `/${locale}/mypage/subscription`;
  const subscriptionPage = new URL(subscriptionPagePath, request.url);
  const supportPagePath = `/${locale}/support`;

  const guard = await authenticateAndGuardApi(RATE_LIMITS.checkoutReturn);
  if ('response' in guard) {
    if (guard.response.status === 401) {
      // The Stripe redirect is a top-level navigation and carries the session
      // cookie, so this is rare: the session expired during checkout. Signing
      // in resumes on the subscription page, where the webhook's row will be.
      return NextResponse.redirect(
        new URL(withReturnPath(`/${locale}/sign-in`, subscriptionPagePath), request.url)
      );
    }
    return guard.response;
  }
  const { user } = guard;

  const sessionId = searchParams.get('session_id');
  if (!sessionId || !sessionId.startsWith('cs_')) {
    return NextResponse.redirect(subscriptionPage);
  }

  let session: Stripe.Checkout.Session;
  try {
    session = await getStripe().checkout.sessions.retrieve(sessionId, {
      expand: ['subscription'],
    });
  } catch (error) {
    captureError(error, '[stripe/checkout/return] failed to retrieve the Checkout Session');
    return NextResponse.redirect(subscriptionPage);
  }

  const sessionCustomerId =
    typeof session.customer === 'string' ? session.customer : (session.customer?.id ?? null);
  const ownCustomerId = await getStripeCustomerId(user.id);
  if (!sessionCustomerId || !ownCustomerId || sessionCustomerId !== ownCustomerId) {
    Sentry.captureMessage(
      `checkout/return: session ${session.id} belongs to customer ${sessionCustomerId ?? 'none'}, not to the signed-in user's customer`,
      'warning'
    );
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  if (session.mode === 'payment') {
    const paid = session.status === 'complete' && session.payment_status === 'paid';
    return NextResponse.redirect(
      new URL(paid ? `${supportPagePath}?status=thanks` : supportPagePath, request.url)
    );
  }

  const subscription =
    session.status === 'complete' &&
    session.mode === 'subscription' &&
    session.subscription &&
    typeof session.subscription !== 'string'
      ? session.subscription
      : null;
  if (!subscription) {
    return NextResponse.redirect(subscriptionPage);
  }

  const success = NextResponse.redirect(
    new URL(`${subscriptionPagePath}?toast=subscription_started`, request.url)
  );

  try {
    await upsertSubscriptionMirror(user.id, subscription);
  } catch (error) {
    captureError(error, '[stripe/checkout/return] failed to mirror the subscription');
  }
  return success;
}
