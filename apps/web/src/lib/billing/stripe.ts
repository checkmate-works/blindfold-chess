import 'server-only';
import Stripe from 'stripe';

let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY is not set');
    }
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2026-02-25.clover',
      typescript: true,
    });
  }
  return _stripe;
}

function lazyEnv(envVarName: string): () => string {
  let cached: string | null = null;
  return () => {
    if (!cached) {
      const value = process.env[envVarName];
      if (!value) {
        throw new Error(`${envVarName} is not set`);
      }
      cached = value;
    }
    return cached;
  };
}

/**
 * Resolved Price IDs by lookup key. Only successful lookups are stored, so a
 * key that was missing in Stripe starts working on the next request once
 * someone attaches it to a Price in the dashboard, without a redeploy.
 */
const priceIdsByLookupKey = new Map<string, string>();

/**
 * Returns the ID of the active Stripe Price that carries `lookupKey`, or
 * throws an error naming the key when no active Price has it.
 *
 * Support Prices are addressed by lookup key (see `support-options.ts`)
 * rather than by Price IDs held in environment variables. Four tier Prices
 * plus the one-time Price would be five IDs to configure in every environment,
 * each differing between Stripe test and live mode, and a missing one would
 * only show up when someone tried to pay. A lookup key is the same string in
 * every environment and is attached to the right Price once, in Stripe.
 *
 * A successful answer is kept for the life of the server process, so a
 * Checkout does not cost an extra Stripe round trip. The flip side: moving a
 * lookup key to a different Price in Stripe (for example with
 * `transfer_lookup_key`) is picked up by a process only after it restarts,
 * which in practice means the next deployment.
 */
export async function resolvePriceIdByLookupKey(lookupKey: string): Promise<string> {
  const cached = priceIdsByLookupKey.get(lookupKey);
  if (cached) {
    return cached;
  }

  const prices = await getStripe().prices.list({
    lookup_keys: [lookupKey],
    active: true,
    limit: 1,
  });
  const price = prices.data[0];
  if (!price) {
    throw new Error(`No active Stripe Price has the lookup key "${lookupKey}"`);
  }

  priceIdsByLookupKey.set(lookupKey, price.id);
  return price.id;
}

export const getStripeWebhookSecret: () => string = lazyEnv('STRIPE_WEBHOOK_SECRET');
