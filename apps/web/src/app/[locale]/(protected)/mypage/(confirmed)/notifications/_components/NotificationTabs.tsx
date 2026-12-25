import { getTranslations } from 'next-intl/server';

import { LinkTabs } from '@/app/[locale]/_components/LinkTabs';
import type { LinkTabItem } from '@/app/[locale]/_components/LinkTabs';

import type { NotificationTab } from '../_lib/tabs';

type Props = {
  active: NotificationTab;
  unreadCounts: Record<NotificationTab, number>;
  locale: string;
};

/**
 * Tab row of the notifications page. A dot after a label says that tab holds
 * something unread; the page opens on the same tab whatever is unread, so the
 * dot is what points at the other one.
 *
 * Async Server Component (reads translations): import it by file path, never
 * through the `_components` barrel, which client components import.
 */
export async function NotificationTabs({ active, unreadCounts, locale }: Props) {
  const t = await getTranslations({ locale, namespace: 'MypageNotifications' });

  const label = (tab: NotificationTab, text: string) =>
    unreadCounts[tab] > 0 ? <UnreadTabLabel text={text} unreadLabel={t('unread')} /> : text;

  const items: LinkTabItem[] = [
    {
      value: 'personal',
      label: label('personal', t('tabPersonal')),
      href: '/mypage/notifications',
    },
    {
      value: 'announcements',
      label: label('announcements', t('tabAnnouncements')),
      href: '/mypage/notifications?tab=announcements',
    },
  ];

  return (
    <LinkTabs
      items={items}
      activeValue={active}
      locale={locale}
      aria-label={t('title')}
      variant="underline"
    />
  );
}

function UnreadTabLabel({ text, unreadLabel }: { text: string; unreadLabel: string }) {
  return (
    <span className="relative inline-flex items-center gap-1.5">
      {text} <span className="h-2 w-2 shrink-0 rounded-full bg-link-primary" aria-hidden="true" />
      <span className="sr-only">{unreadLabel}</span>
    </span>
  );
}
