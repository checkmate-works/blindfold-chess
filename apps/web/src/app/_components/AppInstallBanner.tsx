import type { ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import Link from 'next/link';

import { AppInstallBannerDismissButton } from '@/app/_components/AppInstallBannerDismissButton';
import { ANDROID_BETA_PATH, DEFAULT_LOCALE, iosAppStoreUrl } from '@/config';
import { isSupportedLocale } from '@/i18n/supported-locale';

import {
  APP_INSTALL_BANNER_CLASS,
  APP_INSTALL_VARIANTS,
  type AppInstallVariant,
} from '@/lib/app-install-banner/app-install-banner-script';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

type Props = {
  locale: string;
};

const CTA_CLASSES = `shrink-0 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 ${FOCUS_RING_CLASSES}`;

/**
 * App install banner (アプリ誘導バナー), at the very top of every page in both
 * root layouts: the App Store for iOS browsers other than Safari, the Android
 * testers page for Android.
 *
 * Both variants are always rendered, and both are hidden unless the
 * bootstrap script in `<head>` names one on `<html data-app-install>`; the
 * inline CSS then displays that one alone. The choice cannot be made here:
 * these pages are prerendered HTML shared by every visitor, and reading the
 * User-Agent on the server would make them dynamic. iOS Safari never gets a
 * variant because it already shows Apple's Smart App Banner for this app.
 * Who sees what, dismissal, and why the banner is in the page flow rather
 * than fixed to the viewport are documented on
 * `@/lib/app-install-banner/app-install-banner-script`.
 *
 * The outer element carries no display utility: the inline CSS owns its
 * `display`, and the row layout lives on the inner element.
 *
 * A Server Component, so the copy comes from the server-only `appDownload`
 * namespace and only the close button's label crosses to the client.
 * `async` and importing `next-intl/server`, so it is imported by file path,
 * never through the `_components` barrel.
 */
export async function AppInstallBanner({ locale }: Props) {
  const appLocale = isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
  const [t, tMeta] = await Promise.all([
    getTranslations({ locale: appLocale, namespace: 'appDownload' }),
    getTranslations({ locale: appLocale, namespace: 'metadata' }),
  ]);

  const shared = {
    regionLabel: t('banner.regionLabel'),
    dismissLabel: t('banner.dismiss'),
    appName: tMeta('siteName'),
  };

  return (
    <>
      <BannerVariant
        {...shared}
        variant={APP_INSTALL_VARIANTS.ios}
        subtitle={t('banner.ios.subtitle')}
        cta={
          <a
            href={iosAppStoreUrl(appLocale)}
            target="_blank"
            rel="noopener noreferrer"
            className={CTA_CLASSES}
          >
            {t('banner.ios.cta')}
          </a>
        }
      />
      <BannerVariant
        {...shared}
        variant={APP_INSTALL_VARIANTS.android}
        subtitle={t('banner.android.subtitle')}
        cta={
          <Link
            href={`/${appLocale}/${ANDROID_BETA_PATH}`}
            prefetch={false}
            className={CTA_CLASSES}
          >
            {t('banner.android.cta')}
          </Link>
        }
      />
    </>
  );
}

type BannerVariantProps = {
  variant: AppInstallVariant;
  regionLabel: string;
  dismissLabel: string;
  appName: string;
  subtitle: string;
  cta: ReactNode;
};

function BannerVariant({
  variant,
  regionLabel,
  dismissLabel,
  appName,
  subtitle,
  cta,
}: BannerVariantProps) {
  return (
    <div
      className={`${APP_INSTALL_BANNER_CLASS} border-b border-border bg-card text-foreground`}
      data-variant={variant}
      role="region"
      aria-label={regionLabel}
    >
      <div className="flex items-center gap-2 py-1.5 pr-3 pl-1">
        <AppInstallBannerDismissButton variant={variant} label={dismissLabel} />
        {/* Decorative: the app name sits right beside it. */}
        <Image
          src="/icon-192x192.png"
          alt=""
          width={40}
          height={40}
          className="h-10 w-10 shrink-0 rounded-lg"
        />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-semibold">{appName}</p>
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {cta}
      </div>
    </div>
  );
}
