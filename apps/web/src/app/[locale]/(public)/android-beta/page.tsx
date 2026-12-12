/**
 * Android Early Access (Android 版先行登録, `/android-beta`)
 *
 * @description
 * Temporary page inviting people to use the Android app while it is in closed testing on
 * Google Play, and walking them through joining.
 *
 * The copy calls this early access, not testing: "tester" reads as a duty to report bugs or
 * send feedback, which nobody has. Installing and using the app is all that is asked. It also
 * says that the app uses the same account as the website, so progress syncs and carries over
 * to the public release, whether the account already exists or is created in the app. The
 * word "tester" remains only where Google's own pages put it on screen: the group's name
 * ("Shingan Chess Android Testers"), which a note under step 2 says asks for no feedback, and
 * Google Play's "Become a tester" button. The intro asks only for the install, so that
 * installing stays the one thing people take away. The page is deleted when the app is released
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
 * 1. Sign in to Google in the browser, with the account used for Google Play. Signed out, the
 *    group page offers no way in but "contact the owners and managers".
 * 2. Join the testers' Google Group (`ANDROID_TESTERS_GROUP_URL`). Signed in but not yet a
 *    member, the page shows the join button above a "you don't have permission to access this
 *    content" message, which reads as a dead end; the step's note and the annotated screenshot
 *    are there to get people past it.
 * 3. Opt in on Google Play's testing page (`ANDROID_TESTING_OPT_IN_URL`); Google shows that
 *    page only to members of the group, hence the order.
 * 4. Install from the Google Play listing (`ANDROID_PLAY_STORE_URL`).
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import Image from 'next/image';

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

/** Google's own account page, which also shows which account the browser is signed in with. */
const GOOGLE_SIGN_IN_URL = 'https://accounts.google.com/';

/**
 * The Google Group page as a signed-in non-member sees it, cropped below Google's top bar (so
 * no account avatar), with the join button outlined in red. One English capture (`?hl=en`)
 * serves every locale; the caption gives the button's name in the reader's language too.
 */
const GROUP_JOIN_SCREENSHOT = {
  src: '/images/android-beta/google-group-join-button.webp',
  width: 684,
  height: 404,
};

type Step = {
  title: string;
  body: string;
  /** A quiet aside under the body, less prominent than `note`. */
  aside?: string;
  /** Emphasised: the point at which people give up. */
  note?: string;
  screenshot?: { alt: string; caption: string };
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

  // `hl` shows Google's pages in the page's language whatever the account's language is, so
  // the button labels the copy quotes are the ones on screen.
  const inPageLanguage = (url: string) => `${url}?hl=${locale}`;

  // Order matters: the group can be joined only when signed in, Google shows the opt-in page
  // only to members of the testers' group, and the store listing offers the install only
  // after the opt-in has taken effect.
  const steps: Step[] = [
    {
      title: t('step1Title'),
      body: t('step1Body'),
      linkLabel: t('step1Link'),
      href: GOOGLE_SIGN_IN_URL,
    },
    {
      title: t('step2Title'),
      body: t('step2Body'),
      aside: t('step2Aside'),
      note: t('step2Note'),
      screenshot: { alt: t('step2ImageAlt'), caption: t('step2ImageCaption') },
      linkLabel: t('step2Link'),
      href: inPageLanguage(ANDROID_TESTERS_GROUP_URL),
    },
    {
      title: t('step3Title'),
      body: t('step3Body'),
      linkLabel: t('step3Link'),
      href: inPageLanguage(ANDROID_TESTING_OPT_IN_URL),
    },
    {
      title: t('step4Title'),
      body: t('step4Body'),
      linkLabel: t('step4Link'),
      href: ANDROID_PLAY_STORE_URL,
    },
  ];

  return (
    <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
      <ProseArticle className="space-y-4">
        <p>{t('intro')}</p>
        <p>{t('dataNote')}</p>
        <p>{t('whyNotStore')}</p>

        {/* Numbered on screen: the copy refers to the steps by number ("step 1"). */}
        <ol className="list-decimal ml-6 space-y-4 marker:font-semibold marker:text-foreground">
          {steps.map((step) => (
            <li key={step.href}>
              <h2 className="mt-0 mb-1 text-base font-semibold text-foreground">{step.title}</h2>
              <p className="my-1">{step.body}</p>
              {step.aside && <p className="my-1 text-sm text-muted-foreground">{step.aside}</p>}
              {step.note && (
                <p className="my-2 rounded-md border-l-4 border-primary bg-muted px-3 py-2 font-semibold text-foreground">
                  {step.note}
                </p>
              )}
              {step.screenshot && (
                <figure className="my-2 max-w-sm">
                  <Image
                    {...GROUP_JOIN_SCREENSHOT}
                    alt={step.screenshot.alt}
                    sizes="(max-width: 448px) 100vw, 384px"
                    className="my-0 h-auto w-full rounded-md border border-border"
                  />
                  <figcaption className="mt-1 text-sm text-muted-foreground">
                    {step.screenshot.caption}
                  </figcaption>
                </figure>
              )}
              <p className="my-1">
                <ExternalLink href={step.href}>{step.linkLabel}</ExternalLink>
              </p>
            </li>
          ))}
        </ol>

        <p>
          {t('iosNote')} <ExternalLink href={iosAppStoreUrl(locale)}>{t('iosLink')}</ExternalLink>
        </p>
      </ProseArticle>
    </PageLayout>
  );
}
