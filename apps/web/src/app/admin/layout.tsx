import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NavigationGuardProvider } from 'next-navigation-guard';
import { Inter } from 'next/font/google';

import { BrandLogo } from '@/app/_components';
import { generateThemeCSS } from '@blindfold-chess/ui';
import { EnvironmentRibbon } from 'env-ribbon';
import { NuqsAdapter } from 'nuqs/adapters/next/app';

import { countUnreadAdminNotifications } from '@/lib/admin-notifications/inbox';
import { ThemeProvider, ThemeScript } from '@/lib/theme';

import { ToastProvider } from '@/app/[locale]/_contexts/ToastContext';

import '../globals.css';
import { AdminNotificationBell } from './_components/AdminNotificationBell';
import { AdminShell } from './_components/AdminShell';
import { type AdminNavGroup, AdminSidebarNav } from './_components/AdminSidebarNav';
import { AdminToastContainer } from './_components/AdminToastContainer';
import { requireAdminPage } from './_lib/auth';
import './admin-theme.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Admin Panel',
  robots: { index: false, follow: false },
};

/** Cap admin renders well below the platform's 300s default so a hung one fails visibly. */
export const maxDuration = 60;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // 404 for a signed-out or non-admin visitor. This covers the shell only —
  // each page repeats the call, for the reason in `requireAdminPage`'s TSDoc.
  await requireAdminPage();

  const [t, unreadNotifications] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'Admin' }),
    countUnreadAdminNotifications(),
  ]);

  // What the operators are told about is counted in one place, the bell,
  // which is on every admin page: beside the title in the sidebar, and in the
  // header that replaces the sidebar on small screens. No nav link carries a
  // count of its own. The bell keeps the number current between renders of
  // this layout; see its TSDoc for what `renderedAt` is for.
  const bell = (
    <AdminNotificationBell
      initialCount={unreadNotifications}
      renderedAt={Date.now()}
      label={t('notifications.title')}
    />
  );

  // Sidebar nav: grouped for scannability. Item labels come from i18n (resolved
  // here on the server); group headings are plain English by the admin
  // English-only convention. Active-state highlighting is handled client-side
  // in AdminSidebarNav via usePathname.
  //
  // The dashboard, which the panel opens on, stands alone at the top. The
  // first two groups are the two things the panel is opened for: checking
  // whether the service grows, and deciding about what members post and
  // report. The statistics pages are in the KPI group although their paths are
  // below /admin/users and /admin/challenge-results: they are read to follow
  // figures, not to act on a member.
  const navGroups: AdminNavGroup[] = [
    { links: [{ href: '/admin', label: t('dashboard') }] },
    {
      heading: 'KPI',
      links: [
        { href: '/admin/users/stats', label: t('userStats') },
        { href: '/admin/challenge-results/stats', label: t('challengePlatformStats.navLabel') },
      ],
    },
    {
      heading: 'Moderation',
      links: [
        { href: '/admin/moderation', label: t('moderationOverview') },
        // First of the queues: reports are to be looked at within 24 hours.
        { href: '/admin/reports', label: t('reports.navLabel') },
        // What the automated checks flagged, waiting for a decision.
        { href: '/admin/flagged-content', label: t('flaggedContent.navLabel') },
        // Whether those checks are configured and keeping up.
        { href: '/admin/content-checks', label: t('contentChecks.navLabel') },
        { href: '/admin/challenge-results', label: t('challengeResults.navLabel') },
        { href: '/admin/audit-log', label: t('auditLog') },
        { href: '/admin/activity-log', label: t('activityLog') },
      ],
    },
    {
      // What the team sends out to members in running the service.
      heading: 'Operations',
      links: [{ href: '/admin/announcements', label: t('announcements') }],
    },
    {
      // Developer-curated reference data (defined/edited by the team).
      heading: 'Master Data',
      links: [
        { href: '/admin/articles', label: t('articles') },
        { href: '/admin/glossary', label: t('glossary.navLabel') },
      ],
    },
    {
      // Members and the content they generate.
      heading: 'UGC',
      links: [
        // The members themselves, ahead of what they post.
        { href: '/admin/users', label: t('users') },
        { href: '/admin/topic_posts', label: t('topicPosts.navLabel') },
        { href: '/admin/positions/memory', label: t('positionMemory') },
        { href: '/admin/positions/puzzle', label: t('puzzle') },
        { href: '/admin/chunks', label: t('chunks') },
        { href: '/admin/member-articles', label: t('memberArticles.navLabel') },
      ],
    },
    {
      heading: 'Support',
      links: [{ href: '/admin/supporters', label: t('supporters') }],
    },
    // Achievements has no natural group yet — keep it standalone at the bottom.
    { links: [{ href: '/admin/achievements', label: t('achievements.navLabel') }] },
  ];

  return (
    <html className="admin-theme" lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <ThemeScript />
        <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: generateThemeCSS() }} />
      </head>
      <body className={`${inter.variable} font-sans antialiased bg-background text-foreground`}>
        <EnvironmentRibbon />
        <ThemeProvider disableTransitionOnChange>
          <AdminShell
            headerEnd={bell}
            sidebar={
              <>
                <div className="text-lg font-semibold mb-6 flex items-center gap-2">
                  <BrandLogo alt="Blindfold Chess Logo" size={32} />
                  <span className="min-w-0 flex-1">{t('title')}</span>
                  {/* The small-screen header has its own; two at once would
                      be two links with the same name in the open drawer. */}
                  <span className="hidden lg:block">{bell}</span>
                </div>
                <AdminSidebarNav groups={navGroups} />
              </>
            }
          >
            <ToastProvider>
              <NavigationGuardProvider>
                <NuqsAdapter>{children}</NuqsAdapter>
              </NavigationGuardProvider>
              <AdminToastContainer />
            </ToastProvider>
          </AdminShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
