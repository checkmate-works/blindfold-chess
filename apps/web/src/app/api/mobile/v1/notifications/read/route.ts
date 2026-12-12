import type { MobileUnreadNotificationCount } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  getMobileUnreadNotificationCount,
  markMobileNotificationsRead,
} from '@/lib/mobile-api/notifications';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/** What the body asks to mark read, or undefined for a body that asks nothing. */
function readTarget(body: unknown): { slug: string } | 'all' | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const record = body as Record<string, unknown>;
  if (record.all === true) return 'all';
  if (typeof record.slug === 'string' && record.slug !== '') return { slug: record.slug };
  return undefined;
}

/**
 * Marks read the signed-in user's notifications of one announcement
 * (`{ slug }`, sent when the app opens it) or every one the app lists
 * (`{ all: true }`), and answers the unread count left. Idempotent: rows
 * already read, or a slug nobody was notified of, change nothing.
 *
 * - 400 `invalid_input` — neither a non-empty `slug` nor `all: true`.
 */
export async function POST(request: Request) {
  return withMobileErrors('notifications/read', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const target = readTarget(await readJsonBody(request));
    if (target === undefined) return mobileError('invalid_input', 400);
    await markMobileNotificationsRead(auth.user.id, target);
    const body: MobileUnreadNotificationCount = {
      unreadCount: await getMobileUnreadNotificationCount(auth.user.id),
    };
    return mobileJson(body);
  });
}

export const OPTIONS = mobilePreflight;
