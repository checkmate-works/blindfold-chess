/**
 * Former Challenge Platform Statistics URL (旧 チャレンジ プラットフォーム統計,
 * `/admin/challenge-results/stats`)
 *
 * @description
 * Sends the page's former address to the challenges on the dashboard, where
 * its figures now are.
 */
import { redirect } from 'next/navigation';

import { requireAdminPage } from '@/app/admin/_lib/auth';

export default async function AdminChallengePlatformStatsRedirectPage() {
  await requireAdminPage();

  redirect('/admin?kpi=challenges');
}
