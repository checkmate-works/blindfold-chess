import { getTranslations } from 'next-intl/server';
import Image from 'next/image';

import { iosAppStoreUrl } from '@/config';

import { APP_STORE_BADGES } from '@/lib/app-download/app-store-badges';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import { AppStoreQrCode } from './AppStoreQrCode';

/** Per-placement sizing. `h-10` is Apple's 40px floor for the badge. */
const SIZE_CLASSES = {
  sm: { badge: 'h-10', qr: 'size-20', gap: 'gap-3' },
  lg: { badge: 'h-12', qr: 'size-28', gap: 'gap-6' },
} as const;

type Props = {
  /** The page's language: picks the badge wording and the App Store country. */
  locale: Locale;
  /** `sm` for the footer, `lg` for the landing page's own section. */
  size: keyof typeof SIZE_CLASSES;
  /** Horizontal alignment: the landing section centres, the footer starts left. */
  align: 'start' | 'center';
};

/**
 * The way to the iOS app: the App Store badge, a QR code, and a word on Android.
 *
 * The QR code only appears from `md` up — it is there for a visitor reading on
 * a desktop, who scans it with the phone they would install the app on. A
 * phone cannot scan its own screen.
 *
 * No Google Play badge: there is no Android build on any store yet, and
 * Google's terms only allow the badge as a link to an actual store listing.
 * One line says it is being worked on, with no date — a date left here would
 * outlive its own accuracy. When Android ships, that line becomes the badge.
 *
 * On iOS Safari the Smart App Banner (`apple-itunes-app`, emitted from both
 * root layouts) already offers the app at the top of the page. This panel is
 * the standing route for everyone Safari does not reach: desktops, and other
 * browsers on iOS.
 *
 * The locale arrives as a prop rather than from `getLocale()`: the landing
 * page lives outside the `[locale]` tree and resolves its own language from
 * `?lang=`, cookie and `Accept-Language`.
 */
export async function AppDownloadPanel({ locale, size, align }: Props) {
  const t = await getTranslations({ locale, namespace: 'appDownload' });
  const classes = SIZE_CLASSES[size];
  const badge = APP_STORE_BADGES[locale];
  const storeUrl = iosAppStoreUrl(locale);

  return (
    <div
      className={`flex flex-col ${classes.gap} ${align === 'center' ? 'items-center' : 'items-start'}`}
    >
      <div className={`flex items-center ${classes.gap}`}>
        <a
          href={storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`shrink-0 rounded-lg ${FOCUS_RING_CLASSES}`}
        >
          {/* `unoptimized`: the optimizer passes SVG through untouched, so a
              loader round trip would buy nothing over the file we serve. */}
          <Image
            src={badge.src}
            alt={t('badgeAlt')}
            width={badge.width}
            height={badge.height}
            unoptimized
            className={`${classes.badge} w-auto`}
          />
        </a>
        <AppStoreQrCode
          url={storeUrl}
          label={t('qrLabel')}
          className={`hidden md:block ${classes.qr} shrink-0 rounded-md border border-border`}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t('androidComingSoon')}</p>
    </div>
  );
}
