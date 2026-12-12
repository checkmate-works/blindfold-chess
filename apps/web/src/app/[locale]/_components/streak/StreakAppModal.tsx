'use client';

import Image from 'next/image';
import Link from 'next/link';

import { InfoModal } from '@/app/_components/InfoModal';
import {
  ANDROID_BETA_PATH,
  DEFAULT_LOCALE,
  MOBILE_APP_SETTINGS_URL,
  iosAppStoreUrl,
} from '@/config';
import { isSupportedLocale } from '@/i18n/supported-locale';
import { useSafeLocale } from '@/i18n/use-safe-locale';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { type AppPlatform, detectBrowserAppPlatform } from '@/lib/app-download/app-platform';
import { APP_STORE_BADGES } from '@/lib/app-download/app-store-badges';

import { AppStoreQrCode } from '@/app/[locale]/_components/app-download/AppStoreQrCode';
import {
  FOCUS_RING_CLASSES,
  TEXT_LINK_CLASSES,
  TEXT_LINK_MUTED_CLASSES,
} from '@/app/[locale]/_lib/link-classes';

const PRIMARY_CTA_CLASSES = `inline-flex items-center justify-center rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 ${FOCUS_RING_CLASSES}`;

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

/**
 * The invitation behind the streak flame (ストリークのアプリ誘導): the native
 * app can send a daily practice reminder as a push notification, which the
 * web cannot, so a member who cares about a streak is shown the way to it.
 *
 * What it offers depends on the device it is read on:
 *
 * - a phone (`ios` / `android`): the install button for that phone (the App
 *   Store badge, or the Android testers page while that app is in closed
 *   testing), and, for a member who already has the app, a link straight to
 *   the app's settings screen where the reminder is turned on.
 * - anything else (`other`, a desktop): a QR code to scan with the phone the
 *   app would go on, as `AppDownloadPanel` offers in the footer.
 *
 * Told in the browser, not from the request: this opens on prerendered and
 * client-rendered pages alike, and only the browser can tell an iPad sending
 * a Mac User-Agent from a Mac. Loaded only when the flame is first tapped
 * (`next/dynamic`, no SSR), which also keeps the QR encoder out of every
 * page's bundle.
 */
export default function StreakAppModal({ isOpen, onClose }: Props) {
  const t = useTranslations('Streak');
  const rawLocale = useSafeLocale();
  const locale = isSupportedLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const platform: AppPlatform = detectBrowserAppPlatform(navigator);
  const storeUrl = iosAppStoreUrl(locale);
  const badge = APP_STORE_BADGES[locale];

  const iosBadge = (
    <a
      href={storeUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`shrink-0 rounded-lg ${FOCUS_RING_CLASSES}`}
    >
      {/* `unoptimized`: the optimizer passes SVG through untouched. */}
      <Image
        src={badge.src}
        alt={t('appModal.badgeAlt')}
        width={badge.width}
        height={badge.height}
        unoptimized
        className="h-12 w-auto"
      />
    </a>
  );
  const androidLink = (className: string) => (
    <Link href={`/${locale}/${ANDROID_BETA_PATH}`} prefetch={false} className={className}>
      {platform === 'android' ? t('appModal.androidCta') : t('appModal.androidTesters')}
    </Link>
  );

  return (
    <InfoModal isOpen={isOpen} onClose={onClose} title={t('appModal.title')}>
      <div className="space-y-5 text-sm">
        <p>
          {platform === 'other' ? t('appModal.descriptionDesktop') : t('appModal.descriptionPhone')}
        </p>

        <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-4 py-5 text-center">
          {platform === 'ios' && iosBadge}
          {platform === 'android' && androidLink(PRIMARY_CTA_CLASSES)}
          {platform === 'other' && (
            <>
              <AppStoreQrCode
                url={storeUrl}
                label={t('appModal.qrLabel')}
                className="size-36 shrink-0 rounded-md border border-border"
              />
              <p className="text-xs text-muted-foreground">{t('appModal.scanHint')}</p>
              {iosBadge}
              {androidLink(`text-xs ${TEXT_LINK_MUTED_CLASSES}`)}
            </>
          )}
        </div>

        {platform !== 'other' && (
          <p className="text-center text-xs text-muted-foreground">
            {t('appModal.alreadyInstalled')}{' '}
            <a href={MOBILE_APP_SETTINGS_URL} className={TEXT_LINK_CLASSES}>
              {t('appModal.openSettings')}
            </a>
          </p>
        )}

        <p className="text-center text-xs text-muted-foreground">{t('appModal.sameAccount')}</p>
      </div>
    </InfoModal>
  );
}
