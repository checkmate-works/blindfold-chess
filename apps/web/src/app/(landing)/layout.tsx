import type { Metadata } from 'next';
import { getMessages, getTranslations } from 'next-intl/server';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';

import { AppInstallBanner } from '@/app/_components/AppInstallBanner';
import { ConsentBanner } from '@/app/_components/ConsentBanner';
import { GoogleScripts } from '@/app/_components/GoogleScripts';
import { AUTHOR_NAME, GA_MEASUREMENT_ID, IOS_APP_STORE_ID, SITE_URL } from '@/config';
import { generateThemeCSS } from '@blindfold-chess/ui';
import { EnvironmentRibbon } from 'env-ribbon';

import { AppInstallBootstrapScript } from '@/lib/app-install-banner/AppInstallBootstrapScript';
import { APP_INSTALL_BANNER_CSS } from '@/lib/app-install-banner/app-install-banner-script';
import { ConsentAttributeSync } from '@/lib/consent/ConsentAttributeSync';
import { ConsentBootstrapScript } from '@/lib/consent/ConsentBootstrapScript';
import { CONSENT_BANNER_HIDE_CSS } from '@/lib/consent/consent-bootstrap-script';
import { getLocaleFromRequest } from '@/lib/locale';
import { JsonLd, generateOrganizationSchema, generateWebSiteSchema } from '@/lib/seo/jsonld';
import { StorageAvailabilityProvider } from '@/lib/storage/StorageAvailabilityProvider';
import { ThemeScript } from '@/lib/theme';

import { getLatestBannerAnnouncement } from '@/app/[locale]/(public)/announcements/_lib/queries';
import { AnnouncementBanner } from '@/app/[locale]/_components/AnnouncementBanner';
import { ANNOUNCEMENT_DISMISS_COOKIE } from '@/app/[locale]/_components/announcement-dismiss-script';
import { pickScopedMessages } from '@/app/[locale]/_lib/i18n-scopes';

import '../globals.css';
import { Providers } from './_lib/providers';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

/**
 * Lang-invariant metadata only. Title, description, canonical, hreflang,
 * Open Graph URL/locale, and Twitter card all depend on the `?lang=` query
 * param and therefore live in `page.tsx`'s `generateMetadata` — layouts do
 * not receive `searchParams` in Next.js App Router, so they cannot resolve
 * the landing locale. Anything lang-invariant (authors, metadataBase)
 * stays here and is inherited by the page.
 */
export function generateMetadata(): Metadata {
  return {
    authors: [{ name: AUTHOR_NAME }],
    metadataBase: new URL(SITE_URL),
    itunes: { appId: IOS_APP_STORE_ID },
  };
}

export default async function LandingLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocaleFromRequest();
  const [t, cookieStore, bannerAnnouncement] = await Promise.all([
    getTranslations({ locale, namespace: 'metadata' }),
    cookies(),
    getLatestBannerAnnouncement(locale),
  ]);

  // Load only the namespaces the landing tree's Client Components can reach
  // (the 'landing' scope in `@/app/[locale]/_lib/i18n-scopes`) — the landing
  // copy itself is server-rendered via getTranslations, so the client
  // dictionary here is tiny. `scripts/check-i18n-scopes.ts` recomputes the
  // reachable set and fails the build when this scope's list goes stale.
  let allMessages: Awaited<ReturnType<typeof getMessages>>;
  try {
    allMessages = await getMessages({ locale });
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('[landing/layout] getMessages failed, using empty messages:', error);
    }
    allMessages = {};
  }
  const messages = pickScopedMessages(allMessages as Record<string, unknown>, 'landing');

  const dismissedId = cookieStore.get(ANNOUNCEMENT_DISMISS_COOKIE)?.value;
  const showBanner = bannerAnnouncement && bannerAnnouncement.id !== dismissedId;

  return (
    <html lang={locale} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <ThemeScript />
        <JsonLd data={generateWebSiteSchema(locale, t('siteName'))} />
        <JsonLd data={generateOrganizationSchema()} />
        <style
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `${generateThemeCSS()}\n\n/* No-flash consent banner — the attribute means "already answered". */\n${CONSENT_BANNER_HIDE_CSS}\n\n/* No-flash app install banner — shows only the variant <html data-app-install> names. */\n${APP_INSTALL_BANNER_CSS}`,
          }}
        />
        {/*
          No-flash consent bootstrap. Sets `<html data-consent>` from the
          cookie before first paint so a visitor who has already answered
          never sees the banner flash past. The rule it drives is in the
          inline <style> directly above rather than in `globals.css`, so it is
          render-blocking with <head> even on a cold cache.
        */}
        <ConsentBootstrapScript />
        {/*
          No-flash app install banner bootstrap. Picks the banner variant from
          the User-Agent and the stored dismissal and flags
          `<html data-app-install>`, which the CSS rule above uses to display
          that variant alone. This layout reads cookies anyway, but the banner
          uses the same mechanism as the static `[locale]` tree so there is
          one way it works.
        */}
        <AppInstallBootstrapScript />
      </head>
      <body className={`${inter.variable} font-sans antialiased bg-background text-foreground`}>
        <EnvironmentRibbon />
        {/*
          Above the announcement: the top of the page in both root layouts.
          Hidden unless the bootstrap script in <head> named a variant before
          first paint, so showing it shifts nothing after load.
        */}
        <AppInstallBanner locale={locale} />
        {showBanner && (
          <AnnouncementBanner
            id={bannerAnnouncement.id}
            title={bannerAnnouncement.title}
            href={`/${locale}/announcements/${bannerAnnouncement.slug}`}
          />
        )}
        <StorageAvailabilityProvider>
          {/*
            Re-asserts `data-consent` from the cookie after React strips it —
            which it does whenever `<html>` remounts on the client. Must stay
            ahead of `GoogleScripts`; see the component for why.
          */}
          <ConsentAttributeSync />
          <GoogleScripts gaMeasurementId={GA_MEASUREMENT_ID} />
          <Providers locale={locale} messages={messages}>
            {children}
          </Providers>
          {/* Fixed to the viewport bottom — it shifts nothing on the page. */}
          <ConsentBanner locale={locale} />
        </StorageAvailabilityProvider>
      </body>
    </html>
  );
}
