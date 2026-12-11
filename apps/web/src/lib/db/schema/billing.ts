// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — billing.
//
// Stripe customer linkage and subscription lifecycle state.
import { index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { createdAtOnly, timestamps } from './columns';

/**
 * Stripe Customers -- Supabase user to Stripe customer mapping.
 *
 * @description
 * Maps Supabase Auth user IDs to Stripe customer IDs (1:1).
 * Used as the `customer` parameter when creating Stripe Checkout sessions,
 * preventing duplicate Stripe customers for the same user.
 *
 * @design 1 user = 1 Stripe customer (UNIQUE constraint on userId)
 *
 * On first Checkout, a Stripe customer is created and stored here.
 * Subsequent Checkouts reuse the existing customer ID.
 *
 * @design FKs managed in custom SQL
 *
 * `userId` -> `auth.users` is defined in Supabase-side SQL,
 * following the same pattern as `profiles.id`.
 */
export const stripeCustomers = pgTable('stripe_customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').unique().notNull(), // references auth.users -- FK defined in custom SQL
  stripeCustomerId: varchar('stripe_customer_id', { length: 255 }).unique().notNull(),
  ...createdAtOnly,
});

export type StripeCustomer = typeof stripeCustomers.$inferSelect;
export type NewStripeCustomer = typeof stripeCustomers.$inferInsert;

/**
 * Subscriptions -- Stripe subscription state mirror.
 *
 * @description
 * Mirrors Stripe subscription state in the local DB. Updated by Webhook
 * events (and by the Checkout return route and the cancellation helper).
 *
 * The rows grant nothing: supporting the site unlocks no feature, so no
 * permission check reads this table. It is kept for the jobs the billing code
 * cannot do without it:
 * - refusing a second monthly Checkout, which Stripe would otherwise let
 *   through as a double charge;
 * - showing the user their current support plan on /mypage;
 * - finding the subscriptions to cancel when an account is deleted or banned,
 *   so billing never outlives the account;
 * - auditing for lost webhooks, by comparing each active row's status with
 *   its billing period.
 *
 * One-time support payments are not stored here or anywhere else in the app;
 * Stripe is their ledger.
 *
 * @design status is varchar, not pgEnum
 *
 * Stripe subscription statuses ('active', 'canceled', 'incomplete',
 * 'incomplete_expired', 'past_due', 'trialing', 'unpaid', 'paused')
 * may change in the future. varchar avoids ALTER TYPE migrations.
 * Consistent with the project's existing pattern (topicType, action, etc.).
 *
 * @design No UNIQUE on userId (multi-subscription support)
 *
 * Stripe allows a customer to have multiple subscriptions. While the initial
 * scope is a single plan, this design supports future multi-plan scenarios.
 * UNIQUE is on stripeSubscriptionId instead.
 *
 * @design stripePriceId for future multi-plan identification
 *
 * Stores the Stripe Price ID to identify which plan a subscription belongs to.
 * Monthly support is one $1 Price taken as many times as the supporter's
 * amount, so every support subscription carries the same Price; the amount is
 * in `amountMinor`.
 *
 * @design amountMinor and currency: what the subscription bills per period
 *
 * The Price's unit amount times the subscription item's quantity, in the
 * currency's smallest unit (cents for USD), and the lowercase ISO currency
 * code Stripe uses. Stored rather than derived from `stripePriceId` because
 * the amount lives in the quantity, which the supporter changes in the
 * customer portal; the mirror rewrites both on every subscription event, so
 * they follow that change. Only /mypage reads them, to show the monthly
 * amount. Nullable: rows written before the columns existed have no value
 * until their next event, and the card then leaves the amount out.
 *
 * @design cancelAt timestamp
 *
 * When a user cancels via Stripe Customer Portal, Stripe sets `cancel_at`
 * to the timestamp when the subscription will actually be terminated (equal
 * to `current_period_end`). We store this as a nullable timestamp rather
 * than using the boolean `cancel_at_period_end`, because Stripe's portal
 * cancellation flow sets `cancel_at` without setting `cancel_at_period_end`
 * to true, making the boolean unreliable. A non-null `cancelAt` means
 * cancellation is scheduled; null means the subscription renews normally.
 *
 * @design FKs managed in custom SQL
 *
 * `userId` -> `auth.users` is defined in Supabase-side SQL.
 */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(), // references auth.users -- FK defined in custom SQL
    stripeSubscriptionId: varchar('stripe_subscription_id', { length: 255 }).unique().notNull(),
    stripePriceId: varchar('stripe_price_id', { length: 255 }).notNull(),
    amountMinor: integer('amount_minor'),
    currency: varchar('currency', { length: 3 }),
    status: varchar('status', { length: 50 }).notNull(), // Stripe subscription status
    cancelAt: timestamp('cancel_at', { withTimezone: true }),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (table) => [
    index('idx_subscriptions_user').on(table.userId),
    index('idx_subscriptions_stripe_sub').on(table.stripeSubscriptionId),
    index('idx_subscriptions_status').on(table.userId, table.status),
  ]
);

export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;

/**
 * Stripe Webhook Events -- the ids of webhook events this app has finished
 * processing.
 *
 * @description
 * Stripe delivers each event at least once and in no particular order: a
 * delivery that timed out is re-sent, and two events for the same
 * subscription can arrive with the later one first. The webhook route
 * consults this table before dispatching an event and skips one it has
 * already processed, so a redelivery costs a primary-key lookup instead of a
 * Stripe API call, a write, and a cache invalidation.
 *
 * @design Written after processing, not before
 *
 * The row is inserted once the handler has succeeded. Inserting first and
 * treating a conflict as "already done" would be a tighter dedupe, but it
 * records an event the moment it arrives, so a handler that then failed (and
 * had the route answer 500 so that Stripe retries) would find its own retry
 * skipped as a duplicate. Recording after success means two deliveries of the
 * same event that overlap in flight are both processed; the handlers write
 * the subscription's current state as fetched from Stripe, so the second
 * write is the same as the first and the overlap is harmless.
 *
 * @design Ordering is not solved here
 *
 * This table only recognises an event id it has seen. It cannot tell that a
 * `customer.subscription.updated` carrying `status: active` is older than the
 * `customer.subscription.deleted` processed a moment ago -- the ids are
 * unrelated. That is why the handlers fetch the subscription from Stripe
 * instead of trusting the event payload: whatever order the events arrive in,
 * each write reflects the state Stripe holds at the time it is processed.
 *
 * @design Retention
 *
 * One row per event, a few per subscriber per billing cycle. Nothing prunes
 * the table today; at this volume it will take years to matter, and the rows
 * double as an audit trail of what the endpoint accepted.
 */
export const stripeWebhookEvents = pgTable('stripe_webhook_events', {
  /** Stripe's event id (`evt_...`). */
  eventId: varchar('event_id', { length: 255 }).primaryKey(),
  eventType: varchar('event_type', { length: 100 }).notNull(),
  /** When Stripe created the event (`event.created`), for reconciliation. */
  eventCreatedAt: timestamp('event_created_at', { withTimezone: true }).notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).defaultNow().notNull(),
});

export type StripeWebhookEvent = typeof stripeWebhookEvents.$inferSelect;
export type NewStripeWebhookEvent = typeof stripeWebhookEvents.$inferInsert;
