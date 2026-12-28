import type { ChallengeAttemptPlatform } from '@/lib/challenge/attempt-platform';

/**
 * The challenge results list narrowed to what the dashboard counts as
 * "Recorded": results of the attempts started on `platform` (any when `null`)
 * within `period` (any time when omitted), both read as the dashboard reads
 * them, by the attempt's start.
 *
 * It asks for removed results too, because the dashboard counts what was
 * recorded whether or not moderation removed it later. The list can still
 * differ by a few rows: it shows a result at once, while the dashboard leaves
 * out attempts started in the last minutes, and a result deleted with its
 * account is counted there but has no row here.
 */
export function recordedResultsHref({
  platform,
  period,
}: {
  platform: ChallengeAttemptPlatform | null;
  period?: { startDate: string; endDate: string };
}): string {
  const params = new URLSearchParams();
  if (platform) params.set('platform', platform);
  if (period) {
    params.set('from', period.startDate);
    params.set('to', period.endDate);
  }
  params.set('status', 'all');
  return `/admin/challenge-results?${params}`;
}
