'use server';

// oxlint-disable-next-line ban/revalidate-path -- BanButton has no router.refresh(); this revalidate is what re-renders the admin users surface with the new banned state
import { revalidatePath } from 'next/cache';

import { eq } from 'drizzle-orm';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { cancelAllActiveSubscriptions } from '@/lib/billing/cancel-subscriptions';
import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { db, profiles } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';
import { captureError } from '@/lib/sentry/capture-error';
import { handleAdminActionError } from '@/lib/server-action-error';
import { createAdminClient } from '@/lib/supabase/admin';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

type BanUserError =
  | 'unauthorized'
  | 'cannotBanSelf'
  | 'reasonRequired'
  | 'reasonTooLong'
  | 'failedToBan'
  | 'bannedButSubscriptionNotCanceled';

/**
 * Ban a user: block them at Supabase Auth, flag the profile, record the audit
 * entry, then cancel any Stripe subscription they hold.
 *
 * The subscription is canceled **immediately** and **after** the ban has
 * committed, in that order on purpose. A banned user cannot reach the
 * subscription page (the `(protected)` layout sends them to `/banned`) and the
 * billing actions reject them, so a subscription left running would keep
 * charging for a service they can no longer use, with no self-service way to
 * stop it. Canceling first would risk the opposite failure: a Stripe call that
 * succeeds followed by a ban that does not, leaving a paying user unbanned
 * with their plan revoked. So the ban lands first, and a Stripe failure is
 * reported as `bannedButSubscriptionNotCanceled` rather than rolled back: the
 * moderation outcome stands, and the operator is told to finish the
 * cancellation in the Stripe dashboard: on screen by the returned error, and
 * by a `ban_subscription_not_canceled` notification in the admin inbox, which
 * stays until someone reads it and reaches the hourly email. Unbanning does not restore the plan;
 * the user subscribes again if they wish.
 */
export async function banUser(
  targetUserId: string,
  reason: string
): Promise<AdminActionResult<BanUserError>> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  // Prevent admin from banning themselves
  if (targetUserId === auth.userId) {
    return { error: 'cannotBanSelf' };
  }

  const reasonResult = validateModerationReason(reason);
  if ('error' in reasonResult) {
    return reasonResult;
  }
  const trimmedReason = reasonResult.trimmed;

  // 1. Read whether the user is already banned, for rollback
  const [targetProfile] = await db
    .select({ bannedAt: profiles.bannedAt })
    .from(profiles)
    .where(eq(profiles.id, targetUserId))
    .limit(1);
  const wasAlreadyBanned = Boolean(targetProfile?.bannedAt);

  // 2. Ban at Supabase Auth level first (external API, can't be in DB transaction)
  const adminClient = createAdminClient();
  const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
    ban_duration: '876000h',
  });

  if (error) {
    return handleAdminActionError(
      error,
      `[banUser] Supabase Auth ban ${targetUserId}`,
      'failedToBan'
    );
  }

  // 3. Update profile and record audit log atomically in a DB transaction
  const ipAddress = await getClientIp();
  let bannedUsername: string | undefined;
  try {
    bannedUsername = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(profiles)
        .set({
          bannedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, targetUserId))
        .returning({ username: profiles.username });

      await logModerationAction(tx, {
        actorId: auth.userId,
        action: 'ban',
        targetType: 'user',
        targetId: targetUserId,
        reason: trimmedReason,
        ipAddress,
      });

      return updated?.username;
    });
  } catch (error) {
    // Report before rolling back: the rollback is itself an external call
    // that can throw, and losing the original cause would leave a user banned
    // at the auth level with no profile row or audit entry explaining it.
    const failure = handleAdminActionError(
      error,
      `[banUser] ban state for ${targetUserId}`,
      'failedToBan'
    );
    // Rollback Supabase Auth ban if DB transaction fails. Only for a user who
    // was not banned to begin with: this action accepts one who already was,
    // and lifting the ban there would let them back in.
    if (!wasAlreadyBanned) {
      // The Auth client returns an API failure instead of throwing it, so the
      // result has to be read for a failed rollback to leave a trace.
      const { error: rollbackError } = await adminClient.auth.admin.updateUserById(targetUserId, {
        ban_duration: 'none',
      });
      if (rollbackError) {
        captureError(
          rollbackError,
          `[banUser] rollback failed, ${targetUserId} is left banned at Supabase Auth`
        );
      }
    }
    return failure;
  }

  // The public profile read excludes banned members, so the cached profile
  // has to be expired for `/u/[username]` to answer 404 on the next render
  // rather than after the cache's own revalidation.
  if (bannedUsername) {
    expireProfileCache(bannedUsername);
  }

  // The rankings list no suspended account (`listedOnLeaderboard`), so the
  // change of suspension changes who is on them: purge their caches rather
  // than wait out their lifetime.
  expireLeaderboards();

  revalidatePath('/admin/users');

  try {
    await cancelAllActiveSubscriptions(targetUserId);
  } catch (error) {
    // The moderator is told on screen, but that message is gone with the
    // tab, and the subscription keeps charging until someone cancels it. The
    // inbox keeps the task. It has no transaction to join: the ban is
    // already committed, and what happened is the failure of a call to
    // Stripe. If this write fails too, the error returned below and its
    // Sentry report still stand.
    try {
      await notifyAdmins(db, {
        kind: 'ban_subscription_not_canceled',
        target: { type: 'user', id: targetUserId },
      });
    } catch (notifyError) {
      captureError(notifyError, `[banUser] admin notification for ${targetUserId}`);
    }
    return handleAdminActionError(
      error,
      `[banUser] cancel subscriptions for ${targetUserId}`,
      'bannedButSubscriptionNotCanceled'
    );
  }

  return { success: true };
}
