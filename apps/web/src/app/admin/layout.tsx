import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NavigationGuardProvider } from 'next-navigation-guard';
import { Inter } from 'next/font/google';

import { BrandLogo } from '@/app/_components';
import { generateThemeCSS } from '@blindfold-chess/ui';
import { EnvironmentRibbon } from 'env-ribbon';
import { NuqsAdapter } from 'nuqs/adapters/next/app';

import { countOpenReportedTargets } from '@/lib/moderation/reports/queue';
import { ThemeProvider, ThemeScript } from '@/lib/theme';

import { ToastProvider } from '@/app/[locale]/_contexts/ToastContext';

import '../globals.css';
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

  const [t, openReportedTargets] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'Admin' }),
    countOpenReportedTargets(),
  ]);

  // Sidebar nav: grouped for scannability. Item labels come from i18n (resolved
  // here on the server); group headings are plain English by the admin
  // English-only convention. Active-state highlighting is handled client-side
  // in AdminSidebarNav via usePathname.
  const navGroups: AdminNavGroup[] = [
    { links: [{ href: '/admin', label: t('dashboard') }] },
    {
      heading: 'Users & Moderation',
      links: [
        // First in the group, with the number of targets waiting: reports are
        // to be looked at within 24 hours, so the count is visible from every
        // admin page rather than only on the queue.
        {
          href: '/admin/reports',
          label:
            openReportedTargets > 0
              ? `${t('reports.navLabel')} (${openReportedTargets})`
              : t('reports.navLabel'),
        },
        // Whether the automated avatar and post text checks are configured
        // and keeping up.
        { href: '/admin/content-checks', label: t('contentChecks.navLabel') },
        { href: '/admin/users', label: t('users') },
        { href: '/admin/users/stats', label: t('userStats') },
        { href: '/admin/challenge-results', label: t('challengeResults.navLabel') },
        { href: '/admin/challenge-results/stats', label: t('challengePlatformStats.navLabel') },
        { href: '/admin/audit-log', label: t('auditLog') },
        { href: '/admin/activity-log', label: t('activityLog') },
      ],
    },
    {
      // Developer-curated reference data (defined/edited by the team).
      heading: 'Master Data',
      links: [
        { href: '/admin/articles', label: t('articles') },
        { href: '/admin/announcements', label: t('announcements') },
        { href: '/admin/glossary', label: t('glossary.navLabel') },
      ],
    },
    {
      // User-generated content.
      heading: 'UGC',
      links: [
        { href: '/admin/topic_posts', label: t('topicPosts.navLabel') },
        { href: '/admin/positions/memory', label: t('positionMemory') },
        { href: '/admin/positions/puzzle', label: t('puzzle') },
        { href: '/admin/chunks', label: t('chunks') },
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
            sidebar={
              <>
                <div className="text-lg font-semibold mb-6 flex items-center gap-2">
                  <BrandLogo alt="Blindfold Chess Logo" size={32} />
                  {t('title')}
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
