import { eq } from 'drizzle-orm';

import { db, userExp } from '@/lib/db';
import { getViewerProfile } from '@/lib/users/viewer-profile';

export type MypageDashboardData = {
  username: string | undefined;
  displayName: string | null;
  avatarUrl: string | null;
  totalExp: number;
};

export async function getMypageDashboardData(userId: string): Promise<MypageDashboardData> {
  const [profile, expResult] = await Promise.all([
    getViewerProfile(userId),
    db
      .select({ totalExp: userExp.totalExp })
      .from(userExp)
      .where(eq(userExp.userId, userId))
      .limit(1),
  ]);

  const username = profile?.username;
  const displayName = profile?.displayName ?? null;
  const avatarUrl = profile?.avatarUrl ?? null;
  const totalExp = expResult[0]?.totalExp ?? 0;

  return {
    username,
    displayName,
    avatarUrl,
    totalExp,
  };
}
