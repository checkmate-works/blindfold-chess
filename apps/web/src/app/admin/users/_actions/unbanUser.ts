'use server';

// oxlint-disable-next-line ban/revalidate-path -- UnbanButton has no router.refresh(); this revalidate is what re-renders the admin users surface with the cleared ban
import { revalidatePath } from 'next/cache';

import { eq } from 'drizzle-orm';

import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { db, profiles } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { getClientIp } from '@/lib/security/client-ip';
import { captureError } from '@/lib/sentry/capture-error';
import { handleAdminActionError } from '@/lib/server-action-error';
import { createAdminClient } from '@/lib/supabase/admin';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

type UnbanUserError = 'unauthorized' | 'failedToUnban';

export async function unbanUser(targetUserId: string): Promise<AdminActionResult<UnbanUserError>> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  // 1. Read current bannedAt for rollback
  const [targetProfile] = await db
    .select({ bannedAt: profiles.bannedAt, username: profiles.username })
    .from(profiles)
    .where(eq(profiles.id, targetUserId))
    .limit(1);
  const originalBannedAt = targetProfile?.bannedAt ?? null;

  // 2. Unban at Supabase Auth level first (external API, can't be in DB transaction)
  const adminClient = createAdminClient();
  const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
    ban_duration: 'none',
  });

  if (error) {
    return handleAdminActionError(
      error,
      `[unbanUser] Supabase Auth unban ${targetUserId}`,
      'failedToUnban'
    );
  }

  // 3. Clear ban info and record audit log atomically in a DB transaction
  const ipAddress = await getClientIp();
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(profiles)
        .set({
          bannedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, targetUserId));

      await logModerationAction(tx, {
        actorId: auth.userId,
        action: 'unban',
        targetType: 'user',
        targetId: targetUserId,
        ipAddress,
      });
    });
  } catch (error) {
    // Report before rolling back, for the reason spelled out in `banUser`:
    // the rollback is itself an external call that can throw.
    const failure = handleAdminActionError(
      error,
      `[unbanUser] cleared ban state for ${targetUserId}`,
      'failedToUnban'
    );
    // Rollback Supabase Auth: re-ban the user, restoring original bannedAt.
    // Only for a user who was banned to begin with: this action accepts one
    // who was not, and "restoring" a ban there would lock them out.
    if (originalBannedAt) {
      // The Auth client returns an API failure instead of throwing it, so the
      // result has to be read for a failed rollback to leave a trace.
      const { error: rollbackError } = await adminClient.auth.admin.updateUserById(targetUserId, {
        ban_duration: '876000h',
      });
      if (rollbackError) {
        captureError(
          rollbackError,
          `[unbanUser] rollback failed, ${targetUserId} is left unbanned at Supabase Auth`
        );
      }
      await db
        .update(profiles)
        .set({
          bannedAt: originalBannedAt,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, targetUserId));
    }
    return failure;
  }

  // The public profile read excludes banned members, so the cached 404 has to
  // be expired for `/u/[username]` to show the profile again on the next
  // render rather than after the cache's own revalidation.
  if (targetProfile) {
    expireProfileCache(targetProfile.username);
  }

  // The rankings list no suspended account (`listedOnLeaderboard`), so the
  // change of suspension changes who is on them: purge their caches rather
  // than wait out their lifetime.
  expireLeaderboards();

  revalidatePath('/admin/users');

  return { success: true };
}
