import type { MobileUnreadNotificationCount } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  getMobileUnreadNotificationCount,
  parseNotificationGroups,
} from '@/lib/mobile-api/notifications';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * `{ unreadCount }` of the notifications the app lists in the groups
 * `?kinds=` names (announcements alone when absent), for the dot on the home
 * tab's bell, which asks each time home comes into focus.
 */
export async function GET(request: Request) {
  return withMobileErrors('notifications/unread-count', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const body: MobileUnreadNotificationCount = {
      unreadCount: await getMobileUnreadNotificationCount(
        auth.user.id,
        parseNotificationGroups(new URL(request.url).searchParams.get('kinds'))
      ),
    };
    return mobileJson(body);
  });
}

export const OPTIONS = mobilePreflight;
