'use server';

import { getOptionalUser } from '@/lib/auth';
import { hasActiveSubscription } from '@/lib/billing/subscription';

/**
 * Return whether the currently-signed-in user supports monthly (has an active
 * subscription), or `false` for anonymous visitors. Used by the prerendered
 * support page to swap the monthly amount picker for a "manage your support"
 * link after hydration. Display only: nothing grants or withholds a feature
 * based on this value.
 */
export async function getCurrentUserSupportStatus(): Promise<{
  isAuthenticated: boolean;
  isMonthlySupporter: boolean;
}> {
  const user = await getOptionalUser();
  if (!user) return { isAuthenticated: false, isMonthlySupporter: false };
  const isMonthlySupporter = await hasActiveSubscription(user.id);
  return { isAuthenticated: true, isMonthlySupporter };
}
