import { NextResponse } from 'next/server';

import { requireCronAuth, runCronJob } from '@/lib/cron';
import { sendStreakReminders } from '@/lib/streak/reminders';

/**
 * Vercel Cron entrypoint for the practice reminder (練習のリマインダー).
 *
 * @description
 * Runs every 15 minutes, the grid members choose their reminder time on, and
 * sends the reminder to each member whose chosen time has come in their own
 * time zone and who has not practised on the scheduled date. Late reminders
 * can cross midnight. Due dates and claims are in `claimDueReminders`;
 * delivery and copy are in `sendStreakReminders`. This route
 * is a thin shim — auth + error funnel, both via `@/lib/cron`.
 *
 * @design Schedule timezone
 *
 * Vercel Cron schedules are interpreted in UTC, and every zone in use is a
 * whole quarter-hour off UTC, so a run lands on each member's chosen time
 * whatever their zone. A missed run is caught by the next ones: a reminder
 * stays due for most of an hour after its time.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const authError = requireCronAuth(request);
  if (authError) return authError;

  return runCronJob('Streak reminders', async () => {
    const report = await sendStreakReminders();
    return NextResponse.json({ message: 'Streak reminders sent', ...report });
  });
}
