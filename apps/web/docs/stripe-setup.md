# Stripe Setup Guide

Steps to configure the Stripe Dashboard for supporting Blindfold Chess: monthly
support of any whole-dollar amount from $1 to $500 a month, and one-time support
of any amount from $1, both started from the support page (`/support`). Support is optional and unlocks
nothing; every feature is free for everyone.

## Prerequisites

- [Stripe account](https://dashboard.stripe.com/register)
- Stripe CLI (for local development): `brew install stripe/stripe-cli/stripe`

## 1. Obtaining API Keys

### Test Environment

1. [Stripe Dashboard](https://dashboard.stripe.com/test/apikeys) > Developers > API keys
2. Copy the following keys:
   - **Secret key** (`sk_test_...`) → `STRIPE_SECRET_KEY` in `.env.local`
   - Publishable key is not needed (not used with the Checkout redirect approach)

### Production Environment

1. [Stripe Dashboard](https://dashboard.stripe.com/apikeys) > Developers > API keys
2. Secret key (`sk_live_...`) → `STRIPE_SECRET_KEY` in Vercel environment variables

## 2. Creating the Product & Prices

Support is optional and buys nothing: every feature is free for everyone.
Stripe holds one Product with two Prices. The app finds each Price by its
**lookup key**, not by its Price ID, so no Price ID goes into an environment
variable. The lookup keys are the same in test and live mode.

| Price                | Type      | Amount                        | Lookup key             |
| -------------------- | --------- | ----------------------------- | ---------------------- |
| Monthly, per $1      | Recurring | $1.00 / month                 | `support_monthly_usd`  |
| One-time, any amount | One-off   | Customer chooses ($1 or more) | `support_one_time_usd` |

Monthly support is the $1 Price taken as many times as the supporter's amount:
$7 a month is a subscription to that Price with quantity 7. The supporter picks
or types the amount on the support page ($1 to $500, whole dollars), and later
changes it by changing the quantity in the Customer Portal (section 4). Stripe's
customer-chooses-price option cannot be used for recurring Prices. One-time
support uses that option, so the amount is entered on Stripe's Checkout page.

### Test Environment

1. [Stripe Dashboard](https://dashboard.stripe.com/test/products) > Products > + Add product
2. Configure the Product:
   - **Name**: `Blindfold Chess Support`
   - **Description**: `Optional support for Blindfold Chess` (optional)
3. Add the monthly Price:
   - **Pricing model**: Standard pricing
   - **Price**: `$1.00`
   - **Billing period**: `Monthly`
   - **Currency**: `USD`
   - **Lookup key** (under _Advanced_): `support_monthly_usd`
4. Add the one-time Price:
   - **Pricing model**: Customer chooses price
   - **Currency**: `USD`
   - **Suggested amount**: `$10.00`
   - **Minimum**: `$1.00`
   - **Maximum**: leave empty. One-time support has no upper limit: a mistyped
     amount is charged once and shown on Stripe's page before paying, unlike
     monthly support, whose $500 cap bounds what a mistake bills every month.
   - **Lookup key**: `support_one_time_usd`
5. Save. Check that both Prices are **active** and carry exactly the lookup key
   in the table: a missing or misspelled key makes Checkout for that kind fail.

With the Stripe CLI logged in to the test account, the same can be created from
a terminal:

```bash
stripe products create --name="Blindfold Chess Support" \
  --description="Optional support for Blindfold Chess"
# prod_... from the output:
stripe prices create --product=prod_... --currency=usd --unit-amount=100 \
  -d "recurring[interval]=month" --lookup-key=support_monthly_usd
stripe prices create --product=prod_... --currency=usd \
  -d "custom_unit_amount[enabled]=true" -d "custom_unit_amount[preset]=1000" \
  -d "custom_unit_amount[minimum]=100" --lookup-key=support_one_time_usd
```

### Changing the One-Time Price's Limits

Stripe does not let a Price's amount settings change after it is created. To
change the minimum, maximum or suggested amount, create a new one-time Price
with the new settings and move the lookup key to it in the same call, then
archive the old Price:

```bash
stripe prices create --product=prod_... --currency=usd \
  -d "custom_unit_amount[enabled]=true" -d "custom_unit_amount[preset]=1000" \
  -d "custom_unit_amount[minimum]=100" --lookup-key=support_one_time_usd \
  -d "transfer_lookup_key=true"
stripe prices update price_OLD... --active=false
```

A running server keeps the Price ID it resolved for the key until it restarts
(see Troubleshooting), so the change reaches Checkout with the next deployment.

### Production Environment

Follow the same steps in live mode, with the same lookup keys. Nothing needs to
be copied into Vercel environment variables.

### Migrating an Environment That Has the Old $1 Supporter Plan

Environments set up before support replaced the paid plan already have a $1
monthly Price, and existing supporters are subscribed to it at quantity 1,
which is exactly $1 a month under the new model. **Do not create a new $1
Price there.** Instead:

1. Open the existing $1 monthly Price and set its **Lookup key** to
   `support_monthly_usd`.
2. Optionally rename the Product to `Blindfold Chess Support` and update its
   description.
3. Add the one-time Price to the same Product, as in the test steps above.
4. Remove `STRIPE_PRICE_ID` from the environment variables; it is no longer read.

An environment that was set up with the earlier four monthly tier Prices
(`support_monthly_usd_1`, `_5`, `_10`, `_50`) moves the same way: give the $1
tier Price the `support_monthly_usd` key and archive the other three. Nobody
had subscribed to them in production.

> **Deploy order**: finish the lookup keys in both test and live mode
> **before** deploying the code that reads them. Until a lookup key exists,
> starting a Checkout for that choice fails.

## 3. Webhook Configuration

### Local Development (Stripe CLI)

```bash
# Log in to Stripe CLI
stripe login

# Forward webhooks to the dev server (plain localhost is fine: no cookies involved)
stripe listen --forward-to localhost:3100/api/stripe/webhook

# Copy the webhook signing secret (whsec_...) from the output
# → STRIPE_WEBHOOK_SECRET in .env.local
```

The Stripe CLI only forwards webhooks while it is running.
Keep it running in a separate terminal during development.

### Sending Test Events

```bash
# Simulate a checkout completion event
stripe trigger checkout.session.completed

# Subscription update event
stripe trigger customer.subscription.updated

# Subscription deletion event
stripe trigger customer.subscription.deleted
```

### Production Environment (Stripe Dashboard)

1. [Stripe Dashboard](https://dashboard.stripe.com/webhooks) > Developers > Webhooks
2. Click **+ Add endpoint**
3. Configure the following:
   - **Endpoint URL**: `https://www.blindfold-chess.online/api/stripe/webhook`
   - **Events to send**:
     - `checkout.session.completed`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
4. Save with **Add endpoint**
5. Copy the **Signing secret** (`whsec_...`) from the endpoint details page
   → `STRIPE_WEBHOOK_SECRET` in Vercel environment variables

> **Important**: The webhook secrets for production and local are different.
> Use the secret generated by the Stripe CLI locally, and the secret from the Dashboard in production.

## 4. Customer Portal Configuration

1. [Stripe Dashboard](https://dashboard.stripe.com/test/settings/billing/portal) > Settings > Billing > Customer portal
2. Configure the following:

### Business information

- **Privacy policy**: `https://www.blindfold-chess.online/en/privacy`
- **Terms of service**: `https://www.blindfold-chess.online/en/terms`

### Subscriptions > Cancellations

- **Cancel subscriptions**: Enabled
- **Cancellation reason**: Enabled (optional; collects cancellation reasons)
- **Proration behavior**: `None`

### Subscriptions > Subscription updates

- **Products**: add the `Blindfold Chess Support` Product with only its monthly
  Price (`$1.00 / month`). The portal changes quantities only for subscription
  items whose Price is in this list. Leave the one-time Price out: it is not
  recurring.
- **Switching plans**: Disabled. There is one monthly Price, so there is nothing
  to switch to.
- **Plan quantities** (update quantities): Enabled, with a maximum of `500` if the
  Dashboard offers a limit. This is how a supporter changes their monthly amount:
  the quantity is the number of dollars a month. The app has no screen of its own
  for it.
- **Proration behavior**: `None`. The new amount applies from the next billing
  date.

The quantity limits can also be set from the Stripe CLI, which is how the test
sandbox was configured (find the configuration ID with
`stripe billing_portal configurations list`, and the Product and Price IDs with
`stripe prices list --lookup-keys support_monthly_usd`):

```bash
stripe billing_portal configurations update bpc_... \
  -d "features[subscription_update][enabled]=true" \
  -d "features[subscription_update][default_allowed_updates][0]=quantity" \
  -d "features[subscription_update][proration_behavior]=none" \
  -d "features[subscription_update][products][0][product]=prod_..." \
  -d "features[subscription_update][products][0][prices][0]=price_..." \
  -d "features[subscription_update][products][0][adjustable_quantity][enabled]=true" \
  -d "features[subscription_update][products][0][adjustable_quantity][minimum]=1" \
  -d "features[subscription_update][products][0][adjustable_quantity][maximum]=500"
```

The portal then shows **Update plan** on the subscription, and the supporter
sets the quantity there; the plan reads as `$1.00 / month` with the quantity
beside it, and the total below it is the new monthly amount.

### Payment methods

- **Update payment methods**: Enabled

### Invoices

- **Invoice history**: Enabled

3. **Save changes**

## 5. Environment Variables Summary

### Local Development (`.env.local`)

```env
STRIPE_SECRET_KEY=sk_test_XXXXXXXXXXXXXXXXXXXX
STRIPE_WEBHOOK_SECRET=whsec_XXXXXXXXXXXXXXXXXXXX  # Value from Stripe CLI output
```

### Production (Vercel Environment Variables)

```
STRIPE_SECRET_KEY=sk_live_XXXXXXXXXXXXXXXXXXXX
STRIPE_WEBHOOK_SECRET=whsec_XXXXXXXXXXXXXXXXXXXX  # Signing secret from Dashboard Webhook
```

There is no Price ID variable: Prices are found by lookup key (section 2).
`STRIPE_PRICE_ID` is no longer read and can be deleted from existing environments.

> **Security**: Never add the `NEXT_PUBLIC_` prefix to `STRIPE_SECRET_KEY`.
> It must only be used on the server side.

## 6. Verification Checklist

### Test Environment Verification

- [ ] The Product has the $1 monthly Price and the one-time Price, each with its lookup key
- [ ] Environment variables are correctly set in `.env.local`
- [ ] Local webhooks are being forwarded via `stripe listen`
- [ ] The support page (`/support`) displays correctly, with $5 preselected
- [ ] `/pricing` redirects permanently to `/support`
- [ ] Each preset ($1, $5, $10, $50) and a typed amount (for example $7) opens Stripe
      Checkout at that amount a month; `0`, `501` and `7.5` keep the button disabled
- [ ] Monthly payment completes with test card (`4242 4242 4242 4242`) and returns to
      `/mypage/subscription?status=success`
- [ ] Webhook is received and a record is created in the `subscriptions` table
- [ ] Monthly support is displayed on `/mypage/subscription`, and `/support` shows
      "manage your support" instead of the tiers
- [ ] "Support once" opens Stripe Checkout with an amount field (default $10, $1 or more)
- [ ] One-time payment completes and returns to `/support?status=thanks` with the thank-you message
- [ ] Canceling a Checkout returns to `/support`
- [ ] "Manage your support" redirects to the Customer Portal
- [ ] Changing the quantity in the Customer Portal changes the monthly amount
- [ ] Canceling via Customer Portal sets `cancel_at` to the period-end timestamp
- [ ] Scheduled cancellation is displayed correctly

### Stripe Test Cards

| Card Number           | Purpose                         |
| --------------------- | ------------------------------- |
| `4242 4242 4242 4242` | Successful payment              |
| `4000 0000 0000 0341` | Payment failure (card declined) |
| `4000 0000 0000 3220` | 3D Secure authentication        |

Expiration date: any future date, CVC: any 3 digits

### Production Migration Checklist

- [ ] Production Product and both Prices exist, each with its lookup key, before deploying
- [ ] Production Webhook endpoint has been registered
- [ ] Customer Portal has been configured (terms of service and privacy policy links,
      quantity changes on the monthly Price)
- [ ] Production environment variables have been set in Vercel
  - [ ] `STRIPE_SECRET_KEY` (sk*live*...)
  - [ ] `STRIPE_WEBHOOK_SECRET` (whsec\_...)
- [ ] `STRIPE_PRICE_ID` has been removed from Vercel
- [ ] Test payment succeeds (using a real card or Stripe's production test features, not test mode cards)
- [ ] Webhook events are being delivered successfully in the Dashboard (verify in Webhook logs)

## Troubleshooting

### Webhook Signature Verification Error

```
Webhook signature verification failed
```

- Verify that `STRIPE_WEBHOOK_SECRET` in `.env.local` matches the value from the `stripe listen` output
- In production, use the Signing secret from the Webhook endpoint details in the Dashboard
- Local and production secrets are different

### Checkout Session Creation Error

- The server log names the lookup key it could not find
  (`No active Stripe Price has the lookup key "..."`). Check that a Price in the
  current mode (test or live) carries exactly that key and is active.
- A lookup key moved to a different Price in Stripe is picked up only after the
  server restarts (in practice, the next deployment), because resolved Price IDs
  are kept for the life of the process.

### Customer Portal Not Displaying

- Verify that the Customer Portal is enabled in the Stripe Dashboard
- Verify that the settings are saved under Settings > Billing > Customer portal
