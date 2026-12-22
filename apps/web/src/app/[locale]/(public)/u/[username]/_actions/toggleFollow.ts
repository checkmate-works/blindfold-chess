'use server';

// eslint-disable-next-line ban/revalidate-path -- FollowButton (/u/[username]) and FollowingList (/mypage/following) update via useOptimistic and never router.refresh(); these revalidates are what re-render the server-owned follow state (follower count, list membership) on both surfaces
import { revalidatePath } from 'next/cache';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import { assertNotBlocked } from '@/lib/moderation/block';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { followUser, unfollowUser } from '@/lib/social/follow-write';

import { findPresentableProfileIdByUsername } from '../_lib/queries';

type ToggleFollowResult = { following: boolean } | { error: string };

export async function toggleFollow(
  targetUsername: string,
  locale: string
): Promise<ToggleFollowResult> {
  assertSupportedLocale(locale);

  const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.toggleFollow);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  const targetProfileId = await findPresentableProfileIdByUsername(targetUsername);

  if (!targetProfileId) {
    return { error: 'userNotFound' };
  }

  if (targetProfileId === user.id) {
    return { error: 'cannotFollowSelf' };
  }

  // A block (either direction) severs the follow graph and bars re-following.
  // Since blocking deletes any existing follow row, the only reachable toggle
  // here would be a fresh follow — reject it outright.
  const blocked = await assertNotBlocked(user.id, targetProfileId);
  if (blocked) return blocked;

  // Following first and unfollowing when that changed nothing reads the
  // current state from the insert itself, with no separate read to race.
  const { changed: following } = await followUser(user.id, targetProfileId);
  if (!following) await unfollowUser(user.id, targetProfileId);

  revalidatePath(`/${locale}/u/${targetUsername}`);
  revalidatePath(`/${locale}/mypage/following`);

  return { following };
}
