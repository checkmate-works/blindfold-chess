'use server';

import type { User } from '@supabase/supabase-js';
import { and, desc, eq } from 'drizzle-orm';

import { writeAdsHiddenCookieForUser } from '@/lib/ads/ads-hidden-cookie-writer';
import { discardSessionOfMissingUser, getOptionalUser } from '@/lib/auth';
import { contentReports, db, profiles } from '@/lib/db';
import { hasAcceptedCurrentTerms } from '@/lib/legal/terms-acceptance';
import { reportTargetKey } from '@/lib/moderation/reports/types';
import { captureError } from '@/lib/sentry/capture-error';

import { getUnreadCount as getUnreadNotificationCount } from '@/app/[locale]/(protected)/mypage/(confirmed)/notifications/_lib/queries';

/**
 * The viewer's session and registration state, resolved server-side.
 *
 * `hasProfile` distinguishes a fully-registered member (a `profiles` row exists
 * — username set) from a *provisional* one (signed in but no profile yet; the
 * auth callback routes them to `setup-username`). The client uses it to prompt
 * registration completion instead of opening a composer for a provisional user.
 */
export type SessionUser = {
  user: User | null;
  hasProfile: boolean;
  /**
   * Header display fields from the same profile lookup that decides
   * `hasProfile` — two extra columns on an already-issued PK query, so the
   * header does not need a second round-trip (the former
   * `/api/header-profile` route) after auth resolves. `null` for anonymous
   * and provisional viewers alike.
   */
  profile: { avatarUrl: string | null; displayName: string | null } | null;
  /**
   * Unread notifications for the header bell, counted during the same session
   * round-trip (issued in parallel with the profile lookup, so it costs extra
   * latency only when it is the slower of the two). The badge used to call a
   * `getUnreadCount` Server Action from an effect keyed on `usePathname()`,
   * which meant one `POST /<current-path>` — function invocation, auth check
   * and count query — on every soft navigation, for a number that changes a
   * handful of times a day at most.
   *
   * `0` for anonymous viewers, and `0` whenever the count query fails: no
   * badge is the honest rendering of "we do not know", and a bell count must
   * never be able to fail the auth resolution it now rides on.
   */
  unreadNotificationCount: number;
  /**
   * True only for a registered member (`hasProfile`) with no acceptance of
   * the current terms version; drives the consent prompt.
   *
   * The prompt is guidance, not the gate. `false` whenever the read fails, so
   * a database hiccup never puts an un-dismissable prompt in front of a member
   * who has accepted; what actually stops an unaccepted member from
   * publishing is the server-side check on each write path
   * (`requireCurrentTermsAcceptance`). `false` for anonymous and provisional
   * viewers, who accept the terms when they register.
   */
  termsAcceptanceRequired: boolean;
  /**
   * `reportTargetKey`s of the viewer's own open reports, newest first, at
   * most {@link OPEN_REPORT_KEYS_LIMIT}. The client folds those posts,
   * replies and game comments away for the reporter until the report is
   * resolved, so what they reported disappears from their view at once.
   *
   * Carried on the session read rather than filtered out of each list query:
   * open reports per member are few (new reports are capped per day and the
   * moderators resolve them), so the set is small enough to ride along, and
   * folding on the client also works on statically rendered pages. Filtering
   * the list queries instead would touch every query and drift from their
   * cached counts. A member with more than the limit of open reports sees the
   * oldest ones unfolded.
   *
   * Empty for anonymous and provisional viewers, and whenever the read fails.
   */
  openReportKeys: string[];
};

/** Most open reports carried on the session; see {@link SessionUser.openReportKeys}. */
const OPEN_REPORT_KEYS_LIMIT = 100;

/**
 * Returns the currently-authenticated Supabase user, or `null` for anonymous
 * visitors. Invoked by `AuthProvider` on mount so the client can decide
 * whether to load the Supabase browser SDK.
 *
 * Reading the session on the server (instead of in the root layout) keeps
 * `[locale]/layout.tsx` free of `cookies()` reads, which is the prerequisite
 * for ISR on descendant pages (see F-003 Group A).
 *
 * Any failure (misconfigured env, transient server error, etc.) is coerced
 * to `null` so the client renders as unauthenticated rather than erroring.
 * Auth-resolution failures (e.g. `getOptionalUser()` throwing due to a
 * cookie-decode error, transient Supabase outage, or env misconfiguration)
 * are reported to Sentry before the null is returned, so a real
 * authenticated user silently appearing as anonymous is observable in
 * operations instead of going unnoticed.
 *
 * @sideEffect Removes the session cookie when it names a user that no longer
 * exists (see `discardSessionOfMissingUser` in `@/lib/auth`).
 *
 * @sideEffect Also refreshes the `bfc_ads_hidden` cookie from the user's
 * current ad-free entitlement. This is how cancelled subscriptions stop
 * hiding ads without waiting for the cookie's 7-day TTL to expire: the
 * underlying entitlement queries (`hasActiveSubscription`, `hasActiveGrant`)
 * are tag-cached with `revalidate: 60`, so at most 60 s after a Stripe
 * webhook (`customer.subscription.deleted`) or admin `revokeGrant`, the next
 * `getSessionUser()` call recomputes the entitlement and rewrites the
 * cookie. The cookie refresh is wrapped in its own try/catch so a DB
 * hiccup never breaks the auth path (AuthProvider correctness depends on
 * this function always resolving). Cookie-writer failures are intentionally
 * NOT sent to Sentry — entitlement queries already log at a lower layer via
 * `console.warn`, and a DB blip here is cosmetic rather than an auth signal.
 */
export async function getSessionUser(): Promise<SessionUser> {
  let user: User | null = null;
  try {
    user = await getOptionalUser();
  } catch (error) {
    captureError(error, '[getSessionUser] failed to resolve the session user');
    return {
      user: null,
      hasProfile: false,
      profile: null,
      unreadNotificationCount: 0,
      termsAcceptanceRequired: false,
      openReportKeys: [],
    };
  }

  // Whether this signed-in user has completed registration (has a profile row).
  // Cheap primary-key lookup. A failure is coerced to `false`: showing the
  // "finish registration" prompt is the safe default, and the server-side
  // profile guard is the real gate for content mutations.
  let hasProfile = false;
  let profile: SessionUser['profile'] = null;
  let unreadNotificationCount = 0;
  let termsAcceptanceRequired = false;
  let openReportKeys: string[] = [];
  if (user) {
    // The reads are issued together rather than one after the other: the
    // bell count, the terms state and the open reports live here to spare the
    // client requests, so they must not turn a single round-trip into a
    // waterfall. `allSettled` keeps them independent — each result is coerced
    // separately below, and no rejection can escape into the auth resolution
    // the provider waits on.
    const [profileResult, unreadResult, termsResult, openReportsResult] = await Promise.allSettled([
      db
        .select({
          id: profiles.id,
          avatarUrl: profiles.avatarUrl,
          displayName: profiles.displayName,
        })
        .from(profiles)
        .where(eq(profiles.id, user.id))
        .limit(1),
      // Provisional viewers are counted too, matching what the badge's former
      // Server Action did — it authenticated with `getOptionalUser`, not with
      // a profile guard. Their count is 0 in practice: nothing addresses a
      // notification to a user who has not finished registration.
      getUnreadNotificationCount(user.id),
      // Issued for provisional viewers too, so it can run alongside the
      // profile lookup; the result is ignored below unless there is a profile.
      hasAcceptedCurrentTerms(user.id),
      db
        .select({ targetType: contentReports.targetType, targetId: contentReports.targetId })
        .from(contentReports)
        .where(and(eq(contentReports.reporterId, user.id), eq(contentReports.status, 'open')))
        .orderBy(desc(contentReports.createdAt))
        .limit(OPEN_REPORT_KEYS_LIMIT),
    ]);

    const row = profileResult.status === 'fulfilled' ? profileResult.value[0] : undefined;
    hasProfile = row != null;
    profile = row
      ? { avatarUrl: row.avatarUrl ?? null, displayName: row.displayName ?? null }
      : null;
    unreadNotificationCount = unreadResult.status === 'fulfilled' ? unreadResult.value : 0;
    termsAcceptanceRequired =
      hasProfile && termsResult.status === 'fulfilled' && termsResult.value === false;
    openReportKeys =
      hasProfile && openReportsResult.status === 'fulfilled'
        ? openReportsResult.value.map((report) =>
            reportTargetKey(report.targetType, report.targetId)
          )
        : [];
  }

  if (!user) {
    // This action runs on every page mount and may write cookies, which makes
    // it the place a dead session cookie gets cleaned up — see
    // `discardSessionOfMissingUser`. Without it the proxy would keep treating
    // the visitor as signed in until the token expires. Best-effort: the
    // visitor is already resolved as anonymous, and a failure here only
    // postpones the cleanup to the next page load.
    try {
      await discardSessionOfMissingUser();
    } catch (error) {
      captureError(error, '[getSessionUser] failed to discard the session of a missing user');
    }
  }

  try {
    await writeAdsHiddenCookieForUser(user);
  } catch {
    // Cookie refresh must never fail the auth check. A transient DB error
    // here leaves the cookie in its previous state; it will self-correct
    // on the next page load. The cookie's 7-day TTL also bounds the lag.
  }

  return {
    user,
    hasProfile,
    profile,
    unreadNotificationCount,
    termsAcceptanceRequired,
    openReportKeys,
  };
}
