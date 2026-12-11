import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import Link from 'next/link';

import { Button } from '@/app/_components';
import { ANDROID_BETA_PATH, iosAppStoreUrl } from '@/config';

import type { AppPlatform } from '@/lib/app-download/app-platform';
import { APP_STORE_BADGES } from '@/lib/app-download/app-store-badges';

import { AppDownloadPanel } from '@/app/[locale]/_components/app-download/AppDownloadPanel';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import { StepHeading } from './StepHeading';

type Props = {
  locale: Locale;
  /** The member's device, told from the request's User-Agent by the page. */
  platform: AppPlatform;
};

/**
 * Onboarding step — invites the new member to install the native app for the
 * phone they are signing up on. Server-rendered and passed into the client
 * `OnboardingWizard`, as the belt slide is, so it can reuse the server-only
 * `appDownload` copy and `AppDownloadPanel`; the wizard's shared next/back
 * nav sits under it, because installing is optional.
 *
 * - `ios`: the App Store badge alone, opening the store page.
 * - `android`: a button to the testers page. The Android app is in closed
 *   testing, and its Google Play listing installs nothing for anyone who has
 *   not registered as a tester, so it is never linked to directly; the
 *   testers page walks through registering.
 * - `other` (a desktop, or an iPad sending a Mac User-Agent): the same panel
 *   the footer shows — badge, a QR code to scan with the phone, and the
 *   Android testers link — since the phone in question is not the screen
 *   being read.
 *
 * The member signs in to the app with the account they have just made, which
 * the copy says, so the step does not read as a second sign-up.
 */
export async function AppInstallSlide({ locale, platform }: Props) {
  const t = await getTranslations({ locale, namespace: 'onboardingWizard' });
  const tDownload = await getTranslations({ locale, namespace: 'appDownload' });

  return (
    <section className="space-y-6">
      <div className="space-y-1 text-center">
        <StepHeading>{t(`appInstall.title.${platform}`)}</StepHeading>
        <p className="text-sm text-muted-foreground">{t('appInstall.description')}</p>
      </div>

      <div className="flex justify-center rounded-lg border border-border bg-card px-4 py-8">
        {platform === 'ios' && <IosBadge locale={locale} alt={tDownload('badgeAlt')} />}
        {platform === 'android' && (
          <div className="flex flex-col items-center gap-3 text-center">
            <Link href={`/${locale}/${ANDROID_BETA_PATH}`} prefetch={false}>
              <Button asChild variant="primary" size="lg">
                {t('appInstall.androidCta')}
              </Button>
            </Link>
            <p className="text-xs text-muted-foreground">{t('appInstall.androidNote')}</p>
          </div>
        )}
        {platform === 'other' && <AppDownloadPanel locale={locale} size="lg" align="center" />}
      </div>

      <p className="text-center text-xs text-muted-foreground">{t('appInstall.sameAccount')}</p>
    </section>
  );
}

function IosBadge({ locale, alt }: { locale: Locale; alt: string }) {
  const badge = APP_STORE_BADGES[locale];
  return (
    <a
      href={iosAppStoreUrl(locale)}
      target="_blank"
      rel="noopener noreferrer"
      className={`rounded-lg ${FOCUS_RING_CLASSES}`}
    >
      {/* `unoptimized`: the optimizer passes SVG through untouched. */}
      <Image
        src={badge.src}
        alt={alt}
        width={badge.width}
        height={badge.height}
        unoptimized
        className="h-14 w-auto"
      />
    </a>
  );
}
