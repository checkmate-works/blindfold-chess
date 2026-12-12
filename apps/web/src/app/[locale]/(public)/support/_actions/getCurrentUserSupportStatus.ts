'use server';

import { eq } from 'drizzle-orm';

import { getOptionalUser } from '@/lib/auth';
import { hasActiveSubscription } from '@/lib/billing/subscription';
import { db, profiles } from '@/lib/db';
import type { SupporterBadge } from '@/lib/users/supporter-badge';
import { toSupporterBadge } from '@/lib/users/supporter-badge';

export type SupportStatus = {
  isAuthenticated: boolean;
  isMonthlySupporter: boolean;
  /** Whether the viewer has ever supported, which lets them pick a badge. */
  hasSupported: boolean;
  /** The badge the viewer wears now, or `null` for none. */
  badge: SupporterBadge | null;
};

/**
 * The signed-in viewer's support state for the prerendered support page,
 * overlaid after hydration: whether they support monthly (the amount picker
 * becomes a "manage your support" link), whether they have ever supported
 * (the badge picker appears), and the badge they wear. All `false` / `null`
 * for anonymous visitors. Display only: nothing grants or withholds a
 * feature based on these values.
 */
export async function getCurrentUserSupportStatus(): Promise<SupportStatus> {
  const user = await getOptionalUser();
  if (!user) {
    return { isAuthenticated: false, isMonthlySupporter: false, hasSupported: false, badge: null };
  }
  const [isMonthlySupporter, [profile]] = await Promise.all([
    hasActiveSubscription(user.id),
    db
      .select({
        supporterSince: profiles.supporterSince,
        supporterBadgeShape: profiles.supporterBadgeShape,
        supporterBadgeColor: profiles.supporterBadgeColor,
      })
      .from(profiles)
      .where(eq(profiles.id, user.id))
      .limit(1),
  ]);
  return {
    isAuthenticated: true,
    isMonthlySupporter,
    hasSupported: profile?.supporterSince != null,
    badge: profile ? toSupporterBadge(profile) : null,
  };
}
