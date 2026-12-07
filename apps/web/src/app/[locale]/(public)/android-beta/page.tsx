/**
 * Android Beta Testers (Android 版テスター募集, `/android-beta`)
 *
 * @description
 * Temporary page recruiting testers for the Android app while it is in closed testing on
 * Google Play, and walking them through joining. It is deleted when the app is released
 * publicly; the full release switch (what to delete, what becomes a direct store link) is in
 * the TSDoc of the Android constants in `@/config`, and deleting `ANDROID_BETA_PATH` there
 * turns every link to this page into a compile error.
 *
 * A closed test's Google Play listing cannot be installed from by anyone who has not
 * registered, so the app install banner and the app download panel send Android visitors here
 * rather than to the store.
 *
 * `noindex` and absent from the sitemap (`src/app/_lib/sitemap/static-pages.ts`) on purpose:
 * once the page is deleted, a search result pointing at it would only lead to a 404. Its copy
 * lives in its own `androidBeta` message namespace so that the page and its strings go away
 * as one piece.
 *
 * @flow
 * 1. Join the testers' Google Group (`ANDROID_TESTERS_GROUP_URL`).
 * 2. Opt in on Google Play's testing page (`ANDROID_TESTING_OPT_IN_URL`); Google shows that
 *    page only to members of the group, hence the order.
 * 3. Install from the Google Play listing (`ANDROID_PLAY_STORE_URL`).
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import {
  ANDROID_BETA_PATH,
  ANDROID_PLAY_STORE_URL,
  ANDROID_TESTERS_GROUP_URL,
  ANDROID_TESTING_OPT_IN_URL,
  iosAppStoreUrl,
} from '@/config';

import { PageLayout } from '@/app/[locale]/_components';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

export const generateStaticParams = generateLocaleStaticParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'androidBeta',
    path: ANDROID_BETA_PATH,
    noIndex: true,
  });
}

type Step = {
  title: string;
  body: string;
  linkLabel: string;
  href: string;
};

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={TEXT_LINK_CLASSES}>
      {children}
    </a>
  );
}

export default async function AndroidBetaPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'androidBeta' });

  // Order matters: Google shows the opt-in page only to members of the testers' group, and
  // the store listing offers the install only after the opt-in has taken effect.
  const steps: Step[] = [
    {
      title: t('step1Title'),
      body: t('step1Body'),
      linkLabel: t('step1Link'),
      href: ANDROID_TESTERS_GROUP_URL,
    },
    {
      title: t('step2Title'),
      body: t('step2Body'),
      linkLabel: t('step2Link'),
      href: ANDROID_TESTING_OPT_IN_URL,
    },
    {
      title: t('step3Title'),
      body: t('step3Body'),
      linkLabel: t('step3Link'),
      href: ANDROID_PLAY_STORE_URL,
    },
  ];

  return (
    <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
      <ProseArticle className="space-y-4">
        <p>{t('intro')}</p>
        <p>{t('whyNotStore')}</p>

        <p>{t('accountNote')}</p>

        {/* Numbered on screen: the copy refers to the steps by number ("step 1"). */}
        <ol className="list-decimal ml-6 space-y-4 marker:font-semibold marker:text-foreground">
          {steps.map((step) => (
            <li key={step.href}>
              <h2 className="mt-0 mb-1 text-base font-semibold text-foreground">{step.title}</h2>
              <p className="my-1">{step.body}</p>
              <p className="my-1">
                <ExternalLink href={step.href}>{step.linkLabel}</ExternalLink>
              </p>
            </li>
          ))}
        </ol>

        <p>{t('afterInstall')}</p>

        <p>
          {t('iosNote')} <ExternalLink href={iosAppStoreUrl(locale)}>{t('iosLink')}</ExternalLink>
        </p>
      </ProseArticle>
    </PageLayout>
  );
}
