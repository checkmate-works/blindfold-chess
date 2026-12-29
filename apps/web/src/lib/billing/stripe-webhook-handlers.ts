import * as Sentry from '@sentry/nextjs';
import { eq } from 'drizzle-orm';
import 'server-only';
import type Stripe from 'stripe';

import { getStripe } from '@/lib/billing/stripe';
import { canceledSubscriptionFields } from '@/lib/billing/subscription-constants';
import { recordSupporter } from '@/lib/billing/supporter-record';
import { expireSubscriptionStatus } from '@/lib/cache-expire';
import { db, stripeCustomers, subscriptions } from '@/lib/db';

/**
 * @note Every handler must be safe to run twice for the same event.
 *
 * The route skips an event id it has already recorded as processed
 * (`stripe-webhook-events.ts`), but that record is written after the handler
 * succeeds, so two deliveries of one event that overlap in flight both run.
 * The handlers therefore write the subscription's current state as fetched
 * from Stripe (or, for `deleted`, its terminal state), never an increment,
 * so the second run rewrites what the first wrote.
 */

/**
 * Map a Stripe Subscription object to the DB column values used for
 * both insert and upsert-update operations.
 *
 * `cancelAt` is forced to `null` once the subscription is `canceled`. Stripe
 * keeps `cancel_at` on a subscription that was scheduled to end at the period
 * boundary and then did, but in this mirror a non-null `cancelAt` means
 * "cancellation pending" (see
 * {@link import('@/lib/billing/subscription-constants').isCancellationScheduled})
 * and the /mypage card renders it as such. A terminated row has nothing
 * pending, and `handleSubscriptionDeleted` and `cancelAllActiveSubscriptions`
 * both write `null` for the same reason; this keeps a canceled subscription
 * that reaches the mirror through `customer.subscription.updated` in the same
 * shape.
 */
export function toSubscriptionFields(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  if (!item) {
    throw new Error(`Subscription ${subscription.id} has no items`);
  }
  const terminated = subscription.status === 'canceled';
  // Monthly support is a $1 Price times a quantity, so the amount billed is
  // the product of the two. A Price without a fixed unit amount (none is used
  // for subscriptions today) leaves the amount unknown rather than wrong.
  const unitAmount = item.price.unit_amount;
  return {
    stripePriceId: item.price.id,
    amountMinor: unitAmount === null ? null : unitAmount * (item.quantity ?? 1),
    currency: unitAmount === null ? null : item.price.currency,
    status: subscription.status,
    cancelAt:
      !terminated && subscription.cancel_at ? new Date(subscription.cancel_at * 1000) : null,
    currentPeriodStart: new Date(item.current_period_start * 1000),
    currentPeriodEnd: new Date(item.current_period_end * 1000),
  };
}

/**
 * Write a subscription's current state to the mirror row for `userId`,
 * creating the row if this is the first time the subscription is seen, and
 * expire that user's cached subscription status.
 *
 * Shared by every path that learns about a subscription from Stripe: the
 * `checkout.session.completed` webhook, the recovery branch of
 * `customer.subscription.updated` (an update for a subscription the mirror
 * has never seen), and the Checkout return route, which mirrors the
 * subscription while the user is still being redirected so they do not land
 * ahead of the webhook. All three must write the same columns the same way,
 * or the row's shape would depend on which of them happened to run first.
 */
export async function upsertSubscriptionMirror(
  userId: string,
  subscription: Stripe.Subscription
): Promise<void> {
  const fields = toSubscriptionFields(subscription);

  await db
    .insert(subscriptions)
    .values({
      userId,
      stripeSubscriptionId: subscription.id,
      ...fields,
    })
    .onConflictDoUpdate({
      target: subscriptions.stripeSubscriptionId,
      set: {
        ...fields,
        updatedAt: new Date(),
      },
    });

  expireSubscriptionStatus(userId);
}

/**
 * Handle a `checkout.session.completed` event: mirror the subscription a
 * monthly Checkout created, and, for monthly and paid one-time Checkouts
 * alike, record that the customer has supported the site
 * (`recordSupporter`), which lets them choose a supporter badge.
 *
 * Like `handleSubscriptionUpdated`, it re-fetches the subscription from
 * Stripe rather than trusting the payload. A session with no customer, or
 * one whose customer is not in `stripe_customers`, is reported to Sentry and
 * acknowledged rather than thrown, because no redelivery could make it
 * succeed.
 *
 * A one-time payment is recorded only as that date: the amount and the
 * payment itself stay in Stripe, which is the ledger. It counts only once
 * `payment_status` is `paid`; support Checkout takes cards, which are paid
 * by the time the session completes. Any other session (setup mode, an
 * unpaid payment) is acknowledged and ignored.
 */
export async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const isMonthly = session.mode === 'subscription' && !!session.subscription;
  const isPaidOneTime = session.mode === 'payment' && session.payment_status === 'paid';
  if (!isMonthly && !isPaidOneTime) return;

  const subscriptionId = !session.subscription
    ? null
    : typeof session.subscription === 'string'
      ? session.subscription
      : session.subscription.id;
  const subscription =
    isMonthly && subscriptionId ? await getStripe().subscriptions.retrieve(subscriptionId) : null;
  const what = subscriptionId ? `subscription: ${subscriptionId}` : 'one-time payment';

  if (!session.customer) {
    Sentry.captureMessage(
      `checkout.session.completed: session ${session.id} has no customer (${what})`,
      'error'
    );
    return;
  }
  const customerId = typeof session.customer === 'string' ? session.customer : session.customer.id;
  const [customerRecord] = await db
    .select({ userId: stripeCustomers.userId })
    .from(stripeCustomers)
    .where(eq(stripeCustomers.stripeCustomerId, customerId))
    .limit(1);

  if (!customerRecord) {
    // Every Checkout Session this app creates names a customer that is
    // already in `stripe_customers`, so a session whose customer is unknown
    // was created somewhere else -- a subscription set up by hand in the
    // Stripe dashboard, or a customer that belongs to another environment.
    // No retry can make the row appear, and throwing would turn that into a
    // 500 that Stripe keeps redelivering for three days, inflating the
    // endpoint's failure rate until it gives up. Record it for an operator
    // and acknowledge the event, the same way `handleSubscriptionUpdated`
    // treats an unknown customer.
    Sentry.captureMessage(
      `checkout.session.completed: no stripe_customers record for customer ${customerId} (session: ${session.id}, ${what}). Manual intervention required.`,
      'error'
    );
    return;
  }

  if (subscription) {
    await upsertSubscriptionMirror(customerRecord.userId, subscription);
  }
  await recordSupporter(customerRecord.userId);
}

/**
 * Mirror a subscription after a `customer.subscription.updated` event.
 *
 * The event payload is used only for the subscription id. Stripe does not
 * deliver events in order, so the `status: active` in an `updated` payload
 * may describe a subscription that a `customer.subscription.deleted` event
 * has since terminated -- and if the delivery of that `updated` event was
 * slow or retried, it can arrive after the `deleted` one was processed.
 * Writing the payload would then flip the row back to `active` for good: the
 * user would be refused a new monthly subscription and shown one that no
 * longer exists, with no later event left to correct the row.
 * Fetching the subscription from Stripe at processing time makes every write
 * reflect the state Stripe holds now, whatever order the events took.
 */
export async function handleSubscriptionUpdated(payload: Stripe.Subscription) {
  const subscription = await getStripe().subscriptions.retrieve(payload.id);
  const fields = toSubscriptionFields(subscription);

  const updated = await db
    .update(subscriptions)
    .set({
      ...fields,
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.stripeSubscriptionId, subscription.id))
    .returning({ userId: subscriptions.userId });

  const [existing] = updated;
  if (existing) {
    expireSubscriptionStatus(existing.userId);
  } else {
    const customerId =
      typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;

    const [customerRecord] = await db
      .select({ userId: stripeCustomers.userId })
      .from(stripeCustomers)
      .where(eq(stripeCustomers.stripeCustomerId, customerId))
      .limit(1);

    if (customerRecord) {
      await upsertSubscriptionMirror(customerRecord.userId, subscription);
    } else {
      // Nothing was written, so there is no user whose cached answer changed.
      Sentry.captureMessage(
        `customer.subscription.updated: no stripe_customers record for customer ${customerId} (subscription: ${subscription.id}). Manual intervention required.`,
        'warning'
      );
    }
  }
}

/**
 * Mark the mirror row `canceled` after a `customer.subscription.deleted`
 * event. Unlike the other handlers it writes from the event alone, without a
 * Stripe fetch: deletion is terminal, so no later state can contradict it.
 * An unknown subscription id is reported to Sentry and acknowledged; no row
 * is created for it.
 */
export async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  const deleted = await db
    .update(subscriptions)
    .set(canceledSubscriptionFields())
    .where(eq(subscriptions.stripeSubscriptionId, subscription.id))
    .returning({ userId: subscriptions.userId });

  const [row] = deleted;
  if (row) {
    expireSubscriptionStatus(row.userId);
  } else {
    // Nothing was written, so there is no user whose cached answer changed.
    Sentry.captureMessage(
      `customer.subscription.deleted: no subscription record found for subscription ${subscription.id}. The checkout.session.completed event may have been missed.`,
      'warning'
    );
  }
}
