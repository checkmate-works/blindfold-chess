/**
 * The subscription-status vocabulary and the predicates derived from it.
 *
 * ## Support unlocks nothing
 * A monthly subscription is a way to support the site, not a plan that buys
 * features. No permission, limit or feature may depend on whether a user is
 * subscribed: a reward in return would turn support into a purchase and
 * change what it means. "Active" here answers only the questions the billing
 * code itself has — whether starting another monthly Checkout would bill the
 * user twice, what /mypage shows, which subscriptions to cancel when an
 * account is deleted or banned, and which rows the lost-webhook audit checks.
 *
 * This module must stay free of `server-only`, `@/lib/db`, and drizzle: the
 * /mypage subscription card is a Client Component and answers the same
 * questions about the row it was handed. Anything that needs the database
 * belongs in `subscription.ts` instead.
 */

/**
 * Statuses in which a subscription is live and billing: a user in one of them
 * must not be offered a second monthly Checkout, and /mypage shows them as a
 * current supporter.
 *
 * The name predates the rule that support unlocks nothing; the list itself is
 * still the definition of "active".
 */
export const BENEFIT_ACTIVE_STATUSES = ['active', 'trialing'] as const;

/** Statuses that indicate a displayable (non-terminal) subscription. */
export const DISPLAYABLE_STATUSES = ['active', 'trialing', 'past_due'] as const;

/**
 * True when a mirrored subscription row is currently active.
 *
 * Use this for every in-memory check on a fetched row. Queries that decide
 * which rows to fetch cannot call it — a predicate over a JavaScript object
 * does not compile to SQL — so they filter on {@link BENEFIT_ACTIVE_STATUSES}
 * with drizzle's `inArray` instead. Those two forms are the same rule written
 * twice; widening the status list must keep them in step.
 *
 * ## Why `currentPeriodEnd` is not part of the test
 * The row also carries the period Stripe last told us about, and it is
 * tempting to require that the period still covers now. It is left out
 * deliberately:
 *
 * - Both columns are maintained by the same webhook stream. At renewal the new
 *   period arrives in the same `customer.subscription.updated` event that would
 *   have moved the status, so a period end that has only just slipped into the
 *   past means "we have not processed the renewal yet", not "this user stopped
 *   paying". Requiring `currentPeriodEnd > now` would show a paying supporter
 *   as lapsed, and offer them a second subscription, every time a renewal
 *   webhook is slow.
 * - The SQL form is served by `hasActiveSubscription`, a cached existence
 *   check keyed by user and invalidated by cache tag, never by the clock. It
 *   cannot honestly evaluate a time-dependent term: the answer would freeze at
 *   cache-fill time and stay wrong until something revalidated the tag. So a
 *   stricter rule applied only in memory would let one screen report the
 *   subscription as ended while another still treats it as active.
 *
 * What this leaves open is the mirror image: if the event that should have
 * moved the status never arrives, the row reads as active forever. That is
 * measured rather than pre-empted — a daily job reports any active row whose
 * period ended days ago, so a lost webhook surfaces as a warning to reconcile
 * instead of going unnoticed (see `stale-subscription-periods.ts`). Treating
 * the timestamp as the end would trade that rare stale row for a wrong answer
 * on every slow renewal, which is the more frequent event by far.
 *
 * A scheduled cancellation is a separate question — see
 * {@link isCancellationScheduled}. A subscription with one pending is still
 * active until Stripe actually terminates it.
 */
export function isSubscriptionActive(subscription: { status: string }): boolean {
  return (BENEFIT_ACTIVE_STATUSES as readonly string[]).includes(subscription.status);
}

/**
 * True when the subscription is set to terminate at a known point rather than
 * renew. Stripe fills `cancelAt` in when a user cancels through the customer
 * portal, so this is "cancellation pending", not "cancellation happened":
 * both writers of a terminated row clear the column, and a row that has
 * already reached `canceled` reports false here.
 *
 * Deliberately independent of {@link isSubscriptionActive}. A subscription
 * cancelled mid-period stays active until the period ends, so the two are
 * true at the same time and the UI shows "canceling" over an active plan.
 */
export function isCancellationScheduled(subscription: { cancelAt: Date | null }): boolean {
  return subscription.cancelAt !== null;
}
