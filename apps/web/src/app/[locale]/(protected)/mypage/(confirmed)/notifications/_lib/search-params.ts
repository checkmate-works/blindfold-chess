import { createSearchParamsCache, parseAsInteger, parseAsStringLiteral } from 'nuqs/server';

import { NOTIFICATION_TABS } from './tabs';

/** `?tab=` and `?page=` of the notifications page; an unknown tab reads as `personal`. */
export const notificationsSearchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
  tab: parseAsStringLiteral(NOTIFICATION_TABS).withDefault('personal'),
});
