import 'server-only';

import { adminNotificationDedupeKey } from '@/lib/admin-notifications/notify';

import type { ReportTargetType } from './types';

/**
 * The dedupe key of the admin notification for one reported target. Filing
 * a report (`submitContentReport`) writes the notification under it and
 * closing the target's reports (`closeOpenReports`) resolves the
 * notification by it, so the two must build it the same way: here.
 */
export function reportNotificationKey(targetType: ReportTargetType, targetId: string): string {
  return adminNotificationDedupeKey('report', targetType, targetId);
}
