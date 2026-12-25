/**
 * Former User Statistics URL (旧 ユーザー統計, `/admin/users/stats`)
 *
 * @description
 * Sends the page's former address to the Users panel of the dashboard's
 * summary, where its charts now are.
 */
import { redirect } from 'next/navigation';

import { requireAdminPage } from '@/app/admin/_lib/auth';

import { USER_STATS_HREF } from '../_lib/stats-charts';

export default async function AdminUserStatsRedirectPage() {
  await requireAdminPage();

  redirect(USER_STATS_HREF);
}
