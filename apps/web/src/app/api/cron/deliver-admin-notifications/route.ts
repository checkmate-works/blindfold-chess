import { NextResponse } from 'next/server';

import { deliverAdminDigests } from '@/lib/admin-notifications/digest';
import { pruneAdminNotifications } from '@/lib/admin-notifications/inbox';
import { requireCronAuth, runCronJob } from '@/lib/cron';
import { warnOverdueContentReports } from '@/lib/moderation/reports/overdue';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * Vercel Cron entrypoint for emailing the admin inbox.
 *
 * @description
 * Hourly. Three things, in this order:
 *
 * 1. Raise the Sentry warning `content-reports-overdue` while any report has
 *    been open longer than the 24 hours the terms promise
 *    (`warnOverdueContentReports`). First, so it is raised even when the
 *    email step then fails.
 * 2. Email the inbox (`deliverAdminDigests`): every hour the notifications
 *    that need a decision, and in the first hours of the UTC day the day's
 *    summary of the rest (blocks, new supporters, contact form messages). Nothing is sent when there is nothing
 *    new.
 * 3. Delete notifications and deliveries that were dealt with more than 90
 *    days ago (`pruneAdminNotifications`).
 *
 * What an email carries, and why there are two streams, is in
 * `src/lib/admin-notifications/digest.ts`. This route is a thin shim: auth
 * and the error funnel, both via `@/lib/cron`. A failed send throws into
 * `runCronJob` (500, captured in Sentry) with nothing stamped, so the next
 * hour's run sends the stored payload again under the same idempotency key.
 *
 * @design One hourly schedule for both emails
 *
 * Top of every hour (`0 * * * *`, UTC). Hourly bounds the delay between a
 * report and the moderators hearing of it to about an hour, far inside the
 * 24-hour review promise. The daily summary rides on the same schedule
 * rather than a cron of its own: whether it is due is decided from the
 * clock and from the deliveries already written (`writeInfoDelivery`), so a
 * run that failed at the summary's hour is made up for by the next one,
 * which a once-a-day schedule could not do.
 *
 * @design Auth via `CRON_SECRET`
 *
 * `requireCronAuth` compares timing-safely and answers 500 when
 * `CRON_SECRET` is unset, so a misconfigured deployment is loud instead of
 * accepting `Bearer undefined`.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const authError = requireCronAuth(request);
  if (authError) return authError;

  return runCronJob('Admin notification delivery', async () => {
    const overdueCount = await warnOverdueContentReports();
    const digests = await deliverAdminDigests();
    // Housekeeping must not turn a delivered email into a failed run.
    try {
      await pruneAdminNotifications();
    } catch (error) {
      captureError(error, '[deliver-admin-notifications] prune failed');
    }
    return NextResponse.json({
      message: 'Admin notification delivery completed',
      overdueCount,
      ...digests,
    });
  });
}
