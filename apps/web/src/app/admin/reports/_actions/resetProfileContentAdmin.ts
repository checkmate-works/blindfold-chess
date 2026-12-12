'use server';

import { and, eq, isNull } from 'drizzle-orm';

import { expireProfileCache } from '@/lib/cache-expire';
import { db, profiles } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';
import { handleAdminActionError } from '@/lib/server-action-error';
import { clearAvatar } from '@/lib/users/avatar-update';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

/**
 * Clear a profile's public fields as an admin: display name, bio, flair, FIDE
 * id, the external account names (Chess.com, Lichess, X, Instagram, YouTube)
 * and the avatar. Recorded as `reset_profile`, with the cleared values and the
 * avatar URL in the audit row's metadata.
 *
 * This is the remedy for a reported profile. A ban alone did not cover it:
 * banning only flags the account, and the public profile used to keep
 * showing whatever bio or avatar was reported. (A banned member's public
 * profile is now a 404 as well; the reset is for a profile that should stay
 * up without the offending content, and for a banned member's name and
 * avatar, which still appear beside their past posts until those are
 * removed.)
 *
 * The username and the country are left as they are. The username passed the
 * name filter at registration, there is no way to change it, and it is the
 * profile URL and cache key; a name that is itself the problem is dealt with
 * by banning. Note that `profiles` is readable column by column with the
 * anonymous key, so a banned member's row stays readable through the API: the
 * reset is what empties it.
 *
 * The fields are cleared and logged in one transaction; the avatar is removed
 * afterwards by `clearAvatar`, which deletes the Storage objects and cannot
 * join a database transaction. If that fails the result is `avatarNotCleared`
 * (and the failure is reported): the fields are already reset, and running
 * the reset again retries the avatar, appending a second audit row.
 */
export async function resetProfileContentAdmin(
  userId: string,
  reason: string
): Promise<
  AdminActionResult<
    'unauthorized' | 'reasonRequired' | 'reasonTooLong' | 'profileNotFound' | 'avatarNotCleared'
  >
> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  const reasonResult = validateModerationReason(reason);
  if ('error' in reasonResult) {
    return reasonResult;
  }

  const [profile] = await db
    .select({
      username: profiles.username,
      displayName: profiles.displayName,
      bio: profiles.bio,
      flair: profiles.flair,
      chesscomUsername: profiles.chesscomUsername,
      lichessUsername: profiles.lichessUsername,
      xUsername: profiles.xUsername,
      instagramUsername: profiles.instagramUsername,
      youtubeHandle: profiles.youtubeHandle,
      fideId: profiles.fideId,
      avatarUrl: profiles.avatarUrl,
    })
    .from(profiles)
    .where(and(eq(profiles.id, userId), isNull(profiles.deletedAt)))
    .limit(1);

  if (!profile) {
    return { error: 'profileNotFound' };
  }

  const ipAddress = await getClientIp();
  const { username, ...cleared } = profile;

  await db.transaction(async (tx) => {
    await tx
      .update(profiles)
      .set({
        displayName: null,
        bio: null,
        flair: null,
        chesscomUsername: null,
        lichessUsername: null,
        xUsername: null,
        instagramUsername: null,
        youtubeHandle: null,
        fideId: null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, userId));

    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'reset_profile',
      targetType: 'user',
      targetId: userId,
      reason: reasonResult.trimmed,
      metadata: cleared,
      ipAddress,
    });
  });

  // Expired before the avatar step so the cleared fields are served even if
  // that step fails; `clearAvatar` expires it again once the avatar is gone.
  expireProfileCache(username);

  try {
    await clearAvatar(userId);
  } catch (error) {
    return handleAdminActionError(
      error,
      `[resetProfileContentAdmin] clear avatar for ${userId}`,
      'avatarNotCleared'
    );
  }

  return { success: true };
}
