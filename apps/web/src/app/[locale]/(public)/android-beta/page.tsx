/**
 * Android Early Access (Android 版先行登録, `/android-beta`)
 *
 * @description
 * Temporary page inviting people to use the Android app while it is in closed testing on
 * Google Play, and walking them through joining.
 *
 * The copy calls this early access, not testing: "tester" reads as a duty to report bugs or
 * send feedback, which nobody has. The intro leads with how little it takes (free, two quick
 * steps), because the page is read by people already signed up to the website who are deciding
 * whether it is worth the bother; it does not mention feedback at all, since a reader who has
 * not met the word "tester" yet has no reason to wonder. How to sign in to Google is left
 * unsaid: the visitors are on an Android phone, where they already are. Which account to use is
 * said, before the steps because it is settled at the first one: the browser and the Google Play
 * app can be on different accounts, and Google Play offers the install only to the account that
 * joined. A visitor was stuck on exactly that. The word "tester" remains only
 * where Google's own pages put it on screen (the group's name and Google Play's "Become a
 * tester" button), and the step that sends people there says in a quiet aside that feedback is
 * optional. "Optional", not "not required": the latter reads as feedback being unwelcome. What
 * matters only once the app is installed (that
 * progress syncs with the website and carries over to the public release) comes after the
 * steps, so it does not lengthen the way to the install. The page is deleted when the app is
 * released publicly; the full release switch (what to delete, what becomes a direct store link)
 * is in the TSDoc of the Android constants in `@/config`, and deleting `ANDROID_BETA_PATH`
 * there turns every link to this page into a compile error.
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
 * 1. Join the testers' Google Group (`ANDROID_TESTERS_GROUP_URL`). Signed in but not yet a
 *    member, the page shows the join button above a "you don't have permission to access this
 *    content" message, which reads as a dead end; the step's body and the annotated screenshot
 *    are there to get people past it. Signed out, the group page offers no way in at all, but
 *    on the Android phones this page is shown to, the browser is signed in already.
 * 2. Opt in on Google Play's testing page (`ANDROID_TESTING_OPT_IN_URL`), which then links to
 *    the Google Play listing to install from. Google shows that page only to members of the
 *    group, hence the order. The listing may not offer the install for a few minutes after the
 *    opt-in; the page leaves that unsaid, to stay short.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import Image from 'next/image';

import { Button } from '@/app/_components';
import {
  ANDROID_BETA_PATH,
  ANDROID_TESTERS_GROUP_URL,
  ANDROID_TESTING_OPT_IN_URL,
  iosAppStoreUrl,
} from '@/config';

import { PageLayout } from '@/app/[locale]/_components';
import { ProseArticle } from '@/app/[locale]/_components/ProseArticle';
import { FOCUS_RING_CLASSES, TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

import { ContinuityIllustration, SyncIllustration } from './_components/illustrations';

export const generateStaticParams = generateLocaleStaticParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'androidBeta',
    path: ANDROID_BETA_PATH,
    noIndex: true,
  });
}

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
  /** A quiet aside under the body. */
  aside?: string;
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

  // Order matters: Google shows the opt-in page only to members of the testers' group.
  const steps: Step[] = [
    {
      title: t('step1Title'),
      body: t('step1Body'),
      screenshot: { alt: t('step1ImageAlt'), caption: t('step1ImageCaption') },
      linkLabel: t('step1Link'),
      href: inPageLanguage(ANDROID_TESTERS_GROUP_URL),
    },
    {
      title: t('step2Title'),
      body: t('step2Body'),
      aside: t('step2Aside'),
      linkLabel: t('step2Link'),
      href: inPageLanguage(ANDROID_TESTING_OPT_IN_URL),
    },
  ];

  return (
    <PageLayout title={t('title')} locale={locale} breadcrumb={[{ label: t('title') }]}>
      <ProseArticle className="space-y-4">
        <p>{t('intro')}</p>
        <p className="rounded-md bg-warning-soft px-4 py-3 text-sm text-warning-soft-foreground">
          {t('accountNote')}
        </p>

        <ol className="list-decimal ml-6 space-y-6 marker:font-semibold marker:text-foreground">
          {steps.map((step) => (
            <li key={step.href}>
              <h2 className="mt-0 mb-1 text-base font-semibold text-foreground">{step.title}</h2>
              <p className="my-1">{step.body}</p>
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
              {/* A button, not a text link: it is the one thing to do in the step, and it
                  should be findable without reading the step's text. `not-prose` keeps the
                  prose styles' link underline and colour off it. */}
              <div className="not-prose my-3">
                <a
                  href={step.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-block rounded-md ${FOCUS_RING_CLASSES}`}
                >
                  <Button asChild variant="primary" size="lg">
                    {step.linkLabel}
                  </Button>
                </a>
              </div>
              {step.aside && <p className="my-1 text-sm text-muted-foreground">{step.aside}</p>}
            </li>
          ))}
        </ol>

        <h2 className="mb-1 text-base font-semibold text-foreground">{t('afterTitle')}</h2>
        <p className="mt-1">{t('dataNote')}</p>
        {/* The note's two claims, drawn: progress syncs across the website and both apps, and
            carries over to the public release. `not-prose` keeps the prose image margins off
            the app icons inside. */}
        <div className="not-prose grid max-w-xl gap-3 sm:grid-cols-2">
          <SyncIllustration />
          <ContinuityIllustration nowLabel={t('timelineNow')} releaseLabel={t('timelineRelease')} />
        </div>

        <p>
          {t('iosNote')} <ExternalLink href={iosAppStoreUrl(locale)}>{t('iosLink')}</ExternalLink>
        </p>
      </ProseArticle>
    </PageLayout>
  );
}
