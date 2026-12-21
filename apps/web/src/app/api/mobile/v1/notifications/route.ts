import { mobileAnnouncementLocale } from '@/lib/mobile-api/announcements';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { listMobileNotifications, parseNotificationGroups } from '@/lib/mobile-api/notifications';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * One page of the signed-in user's in-app notifications, newest first
 * (`?page=` 1-based, `?locale=` the app's language, `?kinds=` the groups the
 * app draws, announcements alone when absent), with the unread count. Which
 * types are listed, and why the others stay on the web, is the module TSDoc
 * of `@/lib/mobile-api/notifications`.
 */
export async function GET(request: Request) {
  return withMobileErrors('notifications', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    return mobileJson(
      await listMobileNotifications(
        auth.user.id,
        mobileAnnouncementLocale(searchParams.get('locale')),
        parsePageParam(searchParams.get('page')),
        parseNotificationGroups(searchParams.get('kinds'))
      )
    );
  });
}

export const OPTIONS = mobilePreflight;
