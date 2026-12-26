import { getUserTotalExp } from '@/lib/db/get-user-level';
import { getViewerProfile } from '@/lib/users/viewer-profile';

export type MypageDashboardData = {
  username: string | undefined;
  displayName: string | null;
  avatarUrl: string | null;
  totalExp: number;
};

export async function getMypageDashboardData(userId: string): Promise<MypageDashboardData> {
  const [profile, totalExp] = await Promise.all([
    getViewerProfile(userId),
    getUserTotalExp(userId),
  ]);

  const username = profile?.username;
  const displayName = profile?.displayName ?? null;
  const avatarUrl = profile?.avatarUrl ?? null;

  return {
    username,
    displayName,
    avatarUrl,
    totalExp,
  };
}
