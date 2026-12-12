/**
 * Onboarding Wizard (オンボーディング)
 *
 * @description
 * Post-registration onboarding shown right after a user completes 本登録 on
 * setup-username. A single wizard: (1) profile (avatar/country/bio),
 * (2) arrival announcement — whether to post a "〇〇 joined" card to the home
 * feed, previewed first (new members only, answered once), (3) the native
 * app for the member's device — App Store on iOS, the Android testers page on
 * Android, both with a QR code elsewhere, (4) belt ranks with links to the ranks page and an AI game.
 * Optional throughout.
 *
 * @flow
 * setup-username (本登録 success) → router.push(mypage/onboarding) → /mypage
 *
 * Entry is the one-time post-registration redirect, so the wizard naturally
 * shows once; there is intentionally no completion flag or layout guard
 * (profile fields must not be mandatory).
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

import { detectAppPlatform } from '@/lib/app-download/app-platform';
import { getAuthenticatedUser } from '@/lib/auth';
import { hasJoinAnnouncementDecision } from '@/lib/feed-items/member-joined-mutations';
import { getViewerProfile } from '@/lib/users/viewer-profile';

import { PageLayout } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { OnboardingWizard } from './_components';
import { AppInstallSlide } from './_components/AppInstallSlide';
import { BeltRanksSlide } from './_components/BeltRanksSlide';

type Props = LocalePageProps;

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'onboardingWizard',
    path: 'mypage/onboarding',
    titleKey: 'pageTitle',
    omitDescription: true,
    noIndex: true,
  });
}

export default async function OnboardingPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'onboardingWizard' });

  const user = await getAuthenticatedUser();
  const [profile, hasDecided, requestHeaders] = await Promise.all([
    getViewerProfile(user.id),
    hasJoinAnnouncementDecision(user.id),
    headers(),
  ]);
  // The page is per-member and dynamic already, so reading the User-Agent here
  // costs no static rendering.
  const platform = detectAppPlatform(requestHeaders.get('user-agent'));

  if (!profile) {
    notFound();
  }

  return (
    <PageLayout title={t('pageTitle')} locale={locale}>
      <OnboardingWizard
        locale={locale}
        member={{
          username: profile.username,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          country: profile.country,
          flair: profile.flair,
          supporterBadgeShape: profile.supporterBadgeShape,
          supporterBadgeColor: profile.supporterBadgeColor,
        }}
        currentBio={profile.bio}
        canAnnounce={!hasDecided}
        appSlide={<AppInstallSlide locale={locale} platform={platform} />}
        beltSlide={<BeltRanksSlide locale={locale} />}
      />
    </PageLayout>
  );
}
