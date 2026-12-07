import { and, count, eq, isNull } from 'drizzle-orm';

import { db, likes, topicPosts, userExp } from '@/lib/db';
import { getViewerProfile } from '@/lib/users/viewer-profile';

export type MypageDashboardData = {
  username: string | undefined;
  displayName: string | null;
  avatarUrl: string | null;
  likesCount: number;
  totalExp: number;
};

export async function getMypageDashboardData(userId: string): Promise<MypageDashboardData> {
  const [profile, likesResult, expResult] = await Promise.all([
    getViewerProfile(userId),
    db
      .select({ value: count() })
      .from(likes)
      .innerJoin(topicPosts, eq(likes.targetId, topicPosts.id))
      .where(
        and(
          eq(likes.userId, userId),
          eq(likes.targetType, 'topic_post'),
          isNull(topicPosts.deletedAt)
        )
      ),
    db
      .select({ totalExp: userExp.totalExp })
      .from(userExp)
      .where(eq(userExp.userId, userId))
      .limit(1),
  ]);

  const username = profile?.username;
  const displayName = profile?.displayName ?? null;
  const avatarUrl = profile?.avatarUrl ?? null;
  const likesCount = likesResult[0]?.value ?? 0;
  const totalExp = expResult[0]?.totalExp ?? 0;

  return {
    username,
    displayName,
    avatarUrl,
    likesCount,
    totalExp,
  };
}
