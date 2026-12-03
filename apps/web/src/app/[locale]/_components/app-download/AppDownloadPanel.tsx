import { getTranslations } from 'next-intl/server';
import Image from 'next/image';

import { iosAppStoreUrl } from '@/config';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import { AppStoreQrCode } from './AppStoreQrCode';

/**
 * Apple's official "Download on the App Store" badge, per page language.
 *
 * The files are Apple's own art, served from `public/badges/`. Apple's terms
 * fix the colour, the wording and the aspect ratio, and put the floor for the
 * on-screen height at 40px — `h-10` is that floor, so no size below it. The
 * wording follows the language of the page: an English page never shows the
 * Japanese badge. The width differs per language (the Japanese badge is
 * narrower); the numbers below are each file's own `viewBox`.
 *
 * Typed `Record<Locale, …>` so adding a locale to `SUPPORTED_LOCALES` without
 * adding its badge is a compile-time error rather than a missing image.
 */
const BADGES = {
  en: { src: '/badges/app-store-download-en.svg', width: 120, height: 40 },
  ja: { src: '/badges/app-store-download-ja.svg', width: 109, height: 40 },
  es: { src: '/badges/app-store-download-es.svg', width: 120, height: 40 },
  'pt-BR': { src: '/badges/app-store-download-pt-BR.svg', width: 120, height: 40 },
} as const satisfies Record<
  Locale,
  { readonly src: string; readonly width: number; readonly height: number }
>;

/** Per-placement sizing. */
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
  const badge = BADGES[locale];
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
