import { NextResponse } from 'next/server';

import { requireCronAuth, runCronJob } from '@/lib/cron';
import { notifyOpenContentReports } from '@/lib/moderation/reports/notify';

/**
 * Vercel Cron entrypoint for the moderators' digest of content reports and
 * new blocks.
 *
 * @description
 * Hourly. Emails one digest when there are reports no email has counted yet,
 * reports still open after 12 hours, or blocks between members made since
 * the previous digest counted them, and raises a Sentry warning while any
 * report has been open longer than the 24 hours the terms promise. Blocks
 * ride on this digest rather than on a job of their own because it is the
 * one channel the moderators already read, and it is how the operator is
 * told that a member blocked another. The path still says only
 * `content-reports`: it is registered in `vercel.json` and in the Vercel
 * project, and renaming it would buy nothing but a chance to drop the
 * schedule. See `src/lib/moderation/reports/notify.ts` for what the email
 * carries and why it batches rather than mailing per report or per block.
 * This route is a thin shim — auth + error funnel, both via `@/lib/cron`. A
 * failed send throws into `runCronJob` (500, captured in Sentry) with nothing
 * marked, so the next hour's run retries the persisted payload with the same
 * idempotency key.
 *
 * @design Schedule
 *
 * Top of every hour (`0 * * * *`; Vercel Cron schedules are in UTC, which
 * does not matter for an hourly job). Hourly bounds the delay between a
 * report or a block and the moderators hearing about it to about an hour, far
 * inside the 24-hour review promise. Normal scheduling produces at most 24 digests a day;
 * manual calls are not a quota. Pending delivery batches are reused, and
 * uncertain outcomes stop retrying after 23 hours for operator reconciliation.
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

  return runCronJob('Content-report notification', async () => {
    const result = await notifyOpenContentReports();
    return NextResponse.json({
      message: 'Content-report notification completed',
      ...result,
    });
  });
}
