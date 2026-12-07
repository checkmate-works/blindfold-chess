import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import Link from 'next/link';

import { ANDROID_BETA_PATH, iosAppStoreUrl } from '@/config';

import { APP_STORE_BADGES } from '@/lib/app-download/app-store-badges';

import { FOCUS_RING_CLASSES, TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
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
 * The way to the iOS app: the App Store badge, a QR code, and a link to the
 * Android testers page.
 *
 * The QR code only appears from `md` up — it is there for a visitor reading on
 * a desktop, who scans it with the phone they would install the app on. A
 * phone cannot scan its own screen.
 *
 * No Google Play badge yet: the Android app is in closed testing, and its
 * Google Play listing cannot be installed from by anyone who has not
 * registered as a tester. Google's terms only allow the badge as a link to a
 * store listing people can actually get the app from, so for now a plain
 * text link points at the testers page, which walks through registering.
 * When the app is released publicly, that link becomes the Google Play badge
 * (the switch is described on the Android constants in `@/config`).
 *
 * On phones the top of the page already offers the app: Safari on iOS draws
 * its Smart App Banner (`apple-itunes-app`), and every other phone browser
 * gets the site's own app install banner. This panel is the standing route
 * for desktops, and for visitors who closed that banner.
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
      <Link
        href={`/${locale}/${ANDROID_BETA_PATH}`}
        prefetch={false}
        className={`text-xs ${TEXT_LINK_MUTED_CLASSES}`}
      >
        {t('androidTesters')}
      </Link>
    </div>
  );
}
