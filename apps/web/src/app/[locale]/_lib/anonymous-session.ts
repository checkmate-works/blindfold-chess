import type { SessionUser } from '@/app/[locale]/_actions/getSessionUser';

/**
 * The session of a visitor who is not signed in: what `AuthProvider` assumes
 * until the server answers and when it cannot, and what the server answers
 * when it cannot tell who is asking.
 */
export const ANONYMOUS_SESSION: SessionUser = {
  user: null,
  hasProfile: false,
  profile: null,
  unreadNotificationCount: 0,
  openReportKeys: [],
};
