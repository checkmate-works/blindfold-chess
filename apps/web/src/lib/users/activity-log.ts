import 'server-only';

import { db, userActivityLog } from '../db';
import { captureError } from '../sentry/capture-error';
import { ACTIVITY_PLATFORM_KEY, currentActivityPlatform } from './activity-platform';

type ActivityEvent = {
  userId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
};

/**
 * Record a user activity event, with the platform the current request came
 * from (`activity-platform.ts`), and resolve once it is written. Never
 * rejects: a failed insert is reported via {@link captureError} instead.
 * This table is the only source of the admin Activity Log, so a failure that
 * is dropped silently (a schema drift or an RLS change on
 * `user_activity_log`) would empty that page with nothing alerting anyone.
 *
 * For a route whose whole purpose is the entry: returning a Response ends
 * the request, and the runtime may discard an insert still pending then.
 * Everything else uses {@link logActivityEvent}.
 */
export async function recordActivityEvent(event: ActivityEvent): Promise<void> {
  try {
    const platform = await currentActivityPlatform();
    await db.insert(userActivityLog).values({
      userId: event.userId,
      action: event.action,
      targetType: event.targetType ?? null,
      targetId: event.targetId ?? null,
      metadata: {
        ...event.metadata,
        ...(platform ? { [ACTIVITY_PLATFORM_KEY]: platform } : {}),
      },
    });
  } catch (error) {
    captureError(error, `[logActivityEvent] failed to record ${event.action}`);
  }
}

/**
 * {@link recordActivityEvent} without waiting for it: fire-and-forget, so
 * the log neither delays nor breaks the main action.
 */
export function logActivityEvent(event: ActivityEvent): void {
  void recordActivityEvent(event);
}
