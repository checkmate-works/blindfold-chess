import type { MobileUnreadNotificationCount } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  type MobileNotificationReadTarget,
  getMobileUnreadNotificationCount,
  markMobileNotificationsRead,
  parseNotificationGroups,
} from '@/lib/mobile-api/notifications';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { isValidUUID } from '@/lib/validations/uuid';

export const dynamic = 'force-dynamic';

/** What the body asks to mark read, or undefined for a body that asks nothing. */
function readTarget(body: unknown): MobileNotificationReadTarget | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const record = body as Record<string, unknown>;
  if (record.all === true) return 'all';
  if (typeof record.slug === 'string' && record.slug !== '') return { slug: record.slug };
  if (typeof record.id === 'string' && isValidUUID(record.id)) return { id: record.id };
  return undefined;
}

/**
 * Marks read the signed-in user's notifications of one announcement
 * (`{ slug }`, sent when the app opens it), one notification (`{ id }`,
 * sent when the app opens a member notification) or every one the app
 * lists (`{ all: true }`), among those of the groups `?kinds=` names
 * (announcements alone when absent), and answers the unread count left in
 * them. Idempotent: rows already read, or a slug or id that names none of
 * the user's, change nothing.
 *
 * - 400 `invalid_input` — none of a non-empty `slug`, a UUID `id` or
 *   `all: true`.
 */
export async function POST(request: Request) {
  return withMobileErrors('notifications/read', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const target = readTarget(await readJsonBody(request));
    if (target === undefined) return mobileError('invalid_input', 400);
    const groups = parseNotificationGroups(new URL(request.url).searchParams.get('kinds'));
    await markMobileNotificationsRead(auth.user.id, target, groups);
    const body: MobileUnreadNotificationCount = {
      unreadCount: await getMobileUnreadNotificationCount(auth.user.id, groups),
    };
    return mobileJson(body);
  });
}

export const OPTIONS = mobilePreflight;
