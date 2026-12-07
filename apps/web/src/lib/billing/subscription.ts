import { and, eq, inArray } from 'drizzle-orm';
import 'server-only';

import {
  BENEFIT_ACTIVE_STATUSES,
  BILLING_STATUSES,
  DISPLAYABLE_STATUSES,
} from '@/lib/billing/subscription-constants';
import { subscriptionStatusTag } from '@/lib/cache-tags';
import { db, subscriptions } from '@/lib/db';
import { cachedExistenceCheck } from '@/lib/db/cached-existence-check';

/**
 * True when the user holds an active subscription, for screens that show
 * whether someone is a current supporter. It unlocks nothing.
 *
 * This is the SQL half of the rule `isSubscriptionActive` applies to a fetched
 * row: same status list, expressed as a filter so the database can answer
 * without shipping rows back. Keep the two in step.
 *
 * The result is cached per user and invalidated by cache tag, so it must not
 * depend on the current time — that is also why "active" is status alone and
 * does not look at `currentPeriodEnd`. See `isSubscriptionActive` for the full
 * reasoning.
 */
export const hasActiveSubscription = cachedExistenceCheck(
  {
    keyParts: ['has-active-subscription'],
    tag: subscriptionStatusTag,
    warning: 'Failed to check subscription status:',
  },
  selectActiveSubscription
);

/**
 * True when the user holds a subscription Stripe is still billing — one in a
 * {@link BILLING_STATUSES} status — answered from the database on every call
 * and failing loud. It decides whether a new monthly Checkout may start.
 *
 * This is a wider question than {@link hasActiveSubscription}: `past_due`
 * counts here although /mypage does not show it as a current supporter,
 * because Stripe keeps retrying that charge and a successful retry plus a
 * second subscription would bill the user twice. `unpaid` and `incomplete`
 * do not count: the refused user is sent to /mypage, which does not display
 * those rows, so they would find nothing there to act on.
 *
 * It is uncached and fails loud because it is the gate in front of a payment.
 * `hasActiveSubscription` serves its answer from a 60-second cache and answers
 * `false` when the query fails -- both fine for deciding what a page shows,
 * both wrong here: a subscriber who paid a moment ago would still read as
 * unsubscribed, and a database outage would read as "go ahead". Stripe itself
 * does not stop a customer from holding two subscriptions at once, so this
 * check is the only thing between a double-click (or a stale tab) and a
 * double charge.
 *
 * A failure is thrown, not coerced: the caller has to refuse the Checkout
 * when it cannot tell.
 */
export async function hasBillingSubscriptionUncached(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(eq(subscriptions.userId, userId), inArray(subscriptions.status, [...BILLING_STATUSES]))
    )
    .limit(1);
  return rows.length > 0;
}

function selectActiveSubscription(userId: string) {
  return db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        inArray(subscriptions.status, [...BENEFIT_ACTIVE_STATUSES])
      )
    )
    .limit(1);
}

/**
 * The user's subscription row for display on the /mypage screens — one in a
 * {@link DISPLAYABLE_STATUSES} status, so `past_due` is included even though
 * it is not active; check `isSubscriptionActive` on the row for that.
 *
 * Uncached, and fails soft: `null` means "no displayable row" or "the query
 * failed" (logged), so it must not gate a payment — that is what
 * {@link hasBillingSubscriptionUncached} is for.
 */
export async function getUserSubscription(userId: string) {
  try {
    const [row] = await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          inArray(subscriptions.status, [...DISPLAYABLE_STATUSES])
        )
      )
      .limit(1);
    return row ?? null;
  } catch (error) {
    console.warn('Failed to get user subscription:', error);
    return null;
  }
}
