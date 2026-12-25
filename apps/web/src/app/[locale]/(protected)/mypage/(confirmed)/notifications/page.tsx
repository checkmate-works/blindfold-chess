/**
 * Notifications (通知, `/mypage/notifications`)
 *
 * @description
 * Two tabs under one bell: what is addressed to the signed-in user (あなた宛て)
 * and the site's announcements (お知らせ), each with its own unread dot, a
 * mark-all-read action for the tab on screen, and a link to notification
 * settings.
 *
 * @design The announcements tab lists announcements, not notifications
 * It shows every published announcement, in the order of `/announcements`, and
 * lays the unread dot over the ones the user has an unread notification for.
 * Listing the notification rows instead would leave out every announcement
 * published without sending a notification, and drop the rest after 90 days,
 * when old notifications are deleted. The tab is meant as a way into all the
 * announcements, so it needs all of them.
 *
 * @design The page always opens on あなた宛て
 * Opening on whichever tab has something unread would make the same bell lead
 * to a different place each time. The dot on the other tab says there is
 * something there.
 */
import type { ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/routing';
import { FiSettings } from 'react-icons/fi';

import { getAuthenticatedUser } from '@/lib/auth';
import { ANNOUNCEMENTS_PER_PAGE } from '@/lib/mobile-api/announcements';
import { getUnreadAnnouncementSlugs } from '@/lib/notifications/announcement-read';
import { getMutedNotificationTypes } from '@/lib/notifications/mutes';
import { buildPageHref, clampPage, resolvePagination } from '@/lib/pagination';
import { getViewerProfile } from '@/lib/users/viewer-profile';

import { AnnouncementListLink } from '@/app/[locale]/(public)/announcements/_components/AnnouncementListLink';
import {
  getPublishedAnnouncementCount,
  getPublishedAnnouncementsPaginated,
} from '@/app/[locale]/(public)/announcements/_lib/queries';
import { ListLinkContainer, PageLayout } from '@/app/[locale]/_components';
import { PaginationNav } from '@/app/[locale]/_components/PaginationNav';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocaleSearchPageProps } from '@/app/[locale]/_lib/types';

import { MarkAllReadButton, NotificationItem } from './_components';
import { NotificationTabs } from './_components/NotificationTabs';
import { getNotifications, getUnreadCounts } from './_lib/queries';
import { notificationsSearchParamsCache } from './_lib/search-params';

type Props = LocaleSearchPageProps;

/** What differs between the tabs: the rows of the page on screen, and its place in the pager. */
type TabContent = {
  list: ReactNode;
  currentPage: number;
  totalPages: number;
};

export function generateMetadata({ params }: Props) {
  return createPageMetadata({
    params,
    namespace: 'metadata.mypageNotifications',
    path: 'mypage/notifications',
    noIndex: true,
  });
}

async function loadPersonalTab(userId: string, locale: string, page: number): Promise<TabContent> {
  const [t, { items, totalPages }, mutedTypes, profile] = await Promise.all([
    getTranslations({ locale, namespace: 'MypageNotifications' }),
    getNotifications(userId, page),
    getMutedNotificationTypes(userId),
    getViewerProfile(userId),
  ]);
  const mutedTypeSet = new Set<string>(mutedTypes);

  return {
    list:
      items.length === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <div className="space-y-3">
          {items.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              currentUsername={profile?.username}
              isTypeMuted={mutedTypeSet.has(notification.type)}
            />
          ))}
        </div>
      ),
    currentPage: clampPage(page, totalPages),
    totalPages,
  };
}

async function loadAnnouncementsTab(
  userId: string,
  locale: string,
  page: number
): Promise<TabContent> {
  const loadPage = async () => {
    const totalCount = await getPublishedAnnouncementCount();
    const { currentPage, totalPages, offset } = resolvePagination(
      page,
      totalCount,
      ANNOUNCEMENTS_PER_PAGE
    );
    const announcements = await getPublishedAnnouncementsPaginated(
      locale,
      ANNOUNCEMENTS_PER_PAGE,
      offset
    );
    return { announcements, currentPage, totalPages };
  };

  const [t, tNotifications, { announcements, currentPage, totalPages }, unreadSlugs] =
    await Promise.all([
      getTranslations({ locale, namespace: 'announcements' }),
      getTranslations({ locale, namespace: 'MypageNotifications' }),
      loadPage(),
      getUnreadAnnouncementSlugs(userId),
    ]);

  return {
    list:
      announcements.length === 0 ? (
        <p className="text-muted-foreground">{t('noAnnouncements')}</p>
      ) : (
        <ListLinkContainer>
          {announcements.map((announcement) => (
            <AnnouncementListLink
              key={announcement.id}
              announcement={announcement}
              locale={locale}
              unreadLabel={
                unreadSlugs.has(announcement.slug) ? tNotifications('unread') : undefined
              }
            />
          ))}
        </ListLinkContainer>
      ),
    currentPage,
    totalPages,
  };
}

export default async function NotificationsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'MypageNotifications' });

  const user = await getAuthenticatedUser();
  const { page, tab } = await notificationsSearchParamsCache.parse(searchParams);
  const [unreadCounts, { list, currentPage, totalPages }] = await Promise.all([
    getUnreadCounts(user.id),
    tab === 'announcements'
      ? loadAnnouncementsTab(user.id, locale, page)
      : loadPersonalTab(user.id, locale, page),
  ]);

  const buildHref = buildPageHref(`/${locale}/mypage/notifications`, {
    tab: tab === 'personal' ? null : tab,
  });

  return (
    <PageLayout
      title={t('title')}
      locale={locale}
      breadcrumb={[{ label: t('breadcrumbMypage'), href: '/mypage' }, { label: t('title') }]}
    >
      <NotificationTabs active={tab} unreadCounts={unreadCounts} locale={locale} />

      {/* `min-h-5` is the button's line height, so the row is as tall without it. */}
      <div className="flex min-h-5 items-center justify-end gap-4">
        {unreadCounts[tab] > 0 && <MarkAllReadButton label={t('markAllAsRead')} tab={tab} />}
        <Link
          href="/preferences?tab=notifications"
          locale={locale}
          aria-label={t('settingsLink')}
          title={t('settingsLink')}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <FiSettings className="h-4 w-4" />
        </Link>
      </div>

      {list}

      <PaginationNav
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildHref}
        locale={locale}
      />
    </PageLayout>
  );
}
