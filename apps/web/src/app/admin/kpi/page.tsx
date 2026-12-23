/**
 * Former KPI Dashboard URL (旧 KPI ダッシュボード, `/admin/kpi`)
 *
 * @description
 * Sends the dashboard's former address to `/admin`, where it now is. The
 * path stays the parent of `/admin/kpi/breakdown`, so cutting that URL short
 * leads somewhere too.
 */
import { redirect } from 'next/navigation';

import { requireAdminPage } from '@/app/admin/_lib/auth';

export default async function AdminKpiRedirectPage() {
  await requireAdminPage();

  redirect('/admin');
}
