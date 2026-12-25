import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { NotificationTabs } from './NotificationTabs';

vi.mock('@/i18n/routing');
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));

async function renderTabs(unreadCounts: { personal: number; announcements: number }) {
  render(await NotificationTabs({ active: 'personal', unreadCounts, locale: 'en' }));
}

describe('NotificationTabs', () => {
  it('links each tab to its own URL, the personal one without a parameter', async () => {
    await renderTabs({ personal: 0, announcements: 0 });

    const personal = screen.getByRole('tab', { name: 'tabPersonal' });
    expect(personal).toHaveAttribute('href', '/mypage/notifications');
    expect(personal).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'tabAnnouncements' })).toHaveAttribute(
      'href',
      '/mypage/notifications?tab=announcements'
    );
  });

  it('marks only the tab that holds something unread', async () => {
    await renderTabs({ personal: 0, announcements: 2 });

    expect(screen.getByRole('tab', { name: 'tabPersonal' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'tabAnnouncements unread' })).toBeInTheDocument();
  });
});
