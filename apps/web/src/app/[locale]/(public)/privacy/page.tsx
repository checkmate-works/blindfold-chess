/**
 * Privacy Policy (プライバシーポリシー, `/privacy`)
 *
 * @description
 * Static privacy policy, covering the whole service: the website and the
 * iOS / Android apps. The messages call the whole "the Service" and keep "the
 * Site" for what holds on the website only (cookies, Google Analytics, local
 * storage), since the app uses none of those.
 *
 * What other people can see of a member (profile, leaderboard rows), what a
 * report or a block stores, and what the app sends (diagnostics, push token,
 * time zone, platform) each has its own section, placed right after the
 * personal data section. Revise them, and `LAST_UPDATED`, whenever what the
 * app or the leaderboards expose changes. The terms of service are versioned
 * separately (`CURRENT_TERMS_VERSION`), and a revision here leaves that
 * version alone.
 *
 * Every avatar upload is sent to an outside image-moderation service before
 * it is stored, so the report-and-block section names that service: the
 * member's own picture leaves the Service, which the policy has to say. The
 * terms were not revised for this, because their prohibited conduct already
 * covers what a member uploads. The app's leaderboards show another member's
 * avatar only once it has passed that check, which is why the public-info
 * section says so rather than that the app shows no avatars at all.
 *
 * The last-updated line stays at the bottom through `LastUpdated`, like the
 * other legal pages, rather than under the title with a key of its own.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { LastUpdated } from '@/app/[locale]/_components/LastUpdated';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

export const generateStaticParams = generateLocaleStaticParams;

/** Date this policy was last revised (single source of truth, not per-locale). */
const LAST_UPDATED = '2026-12-23';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'privacy', path: 'privacy' });
}

export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'privacy' });

  return (
    <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
      <ProseArticle className="space-y-4">
        <SectionTitle>{t('title')}</SectionTitle>
        <p>{t('introduction')}</p>

        <SectionTitle>{t('personalDataTitle')}</SectionTitle>
        <p>{t('personalDataDescription')}</p>

        <SectionTitle>{t('publicInfoTitle')}</SectionTitle>
        <p>{t('publicInfoDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('publicInfoItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('publicInfoItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('publicInfoItem3')}</li>
        </ul>
        <p>{t('publicInfoControls')}</p>

        <SectionTitle>{t('moderationTitle')}</SectionTitle>
        <p>{t('moderationDescription')}</p>
        <p>{t('moderationAvatarCheck')}</p>

        <SectionTitle>{t('mobileAppTitle')}</SectionTitle>
        <p>{t('mobileAppDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('mobileAppItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('mobileAppItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('mobileAppItem3')}</li>
          <li className="text-foreground/90 pl-2">{t('mobileAppItem4')}</li>
          <li className="text-foreground/90 pl-2">{t('mobileAppItem5')}</li>
          <li className="text-foreground/90 pl-2">{t('mobileAppItem6')}</li>
        </ul>

        <SectionTitle>{t('cookiesTitle')}</SectionTitle>
        <p>{t('cookiesDescription')}</p>

        <SectionTitle>{t('analyticsTitle')}</SectionTitle>
        <p>{t('analyticsDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('analyticsItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('analyticsItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('analyticsItem3')}</li>
        </ul>
        <p>
          {t('analyticsPrivacyPolicy')}{' '}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={TEXT_LINK_MUTED_CLASSES}
          >
            {t('googlePrivacyPolicyLink')}
          </a>
        </p>
        <p>{t('analyticsConsent')}</p>

        <SectionTitle>{t('localStorageTitle')}</SectionTitle>
        <p>{t('localStorageDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('localStorageItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('localStorageItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('localStorageItem3')}</li>
        </ul>
        <p>{t('localStorageNote')}</p>

        <SectionTitle>{t('thirdPartyLinksTitle')}</SectionTitle>
        <p>{t('thirdPartyLinksDescription')}</p>

        <SectionTitle>{t('childrenPrivacyTitle')}</SectionTitle>
        <p>{t('childrenPrivacyDescription')}</p>

        <SectionTitle>{t('yourRightsTitle')}</SectionTitle>
        <p>{t('yourRightsDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('yourRightsItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('yourRightsItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('yourRightsItem3')}</li>
          <li className="text-foreground/90 pl-2">{t('yourRightsItem4')}</li>
        </ul>

        <SectionTitle>{t('cookieDetailsTitle')}</SectionTitle>
        <p>{t('cookieDetailsDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('cookieDetailsItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('cookieDetailsItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('cookieDetailsItem3')}</li>
        </ul>
        <p>{t('cookieDetailsNote')}</p>

        <SectionTitle>{t('dataRetentionTitle')}</SectionTitle>
        <p>{t('dataRetentionDescription')}</p>
        <ul className="list-disc ml-6 space-y-2">
          <li className="text-foreground/90 pl-2">{t('dataRetentionItem1')}</li>
          <li className="text-foreground/90 pl-2">{t('dataRetentionItem2')}</li>
          <li className="text-foreground/90 pl-2">{t('dataRetentionItem3')}</li>
        </ul>

        <SectionTitle>{t('changesTitle')}</SectionTitle>
        <p>{t('changesDescription')}</p>

        <div className="text-right">
          <LastUpdated locale={locale} date={LAST_UPDATED} />
        </div>
      </ProseArticle>
    </PageLayout>
  );
}
