import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/app/[locale]/_lib/types';

import type { AndroidBetaInviteCopy } from './AndroidBetaInviteModal';

/**
 * Screenshots of the Android app, captured from the release build on an
 * emulator at 1080 px wide, cropped below the status bar and above the
 * gesture bar, and scaled to half.
 *
 * The Dojo comes in one copy per language: the app follows the phone's
 * language, so a visitor reading the site in Spanish is shown the screen
 * they will get.
 *
 * Voice input has one copy, in English, for every language. It shows the
 * voice panel listening, which needs the phone's on-device speech model for
 * the app's language, so it was taken once rather than four times; the
 * panel's layout is the same in every language, and the slide's text says
 * what it does.
 */
const DOJO_SCREENSHOT_SIZE = { width: 540, height: 995 };
const dojoScreenshot = (locale: Locale) => `/images/android-beta/app-dojo-${locale}.webp`;
const VOICE_SCREENSHOT = {
  src: '/images/android-beta/app-voice-en.webp',
  width: 540,
  height: 1032,
};

/**
 * Resolve the invitation modal's content on the server, for a Server
 * Component to hand to `AndroidBetaInviteModal` as props. Imports
 * `next-intl/server`, so a Client Component must not import this file (the
 * type it returns lives with the modal for that reason).
 */
export async function getAndroidBetaInviteCopy(locale: Locale): Promise<AndroidBetaInviteCopy> {
  const t = await getTranslations({ locale, namespace: 'androidBeta.invite' });

  const slides = [
    {
      title: t('slide1Title'),
      body: t('slide1Body'),
      image: { ...VOICE_SCREENSHOT, alt: t('slide1ImageAlt') },
    },
    {
      title: t('slide2Title'),
      body: t('slide2Body'),
      image: { src: dojoScreenshot(locale), alt: t('slide2ImageAlt'), ...DOJO_SCREENSHOT_SIZE },
    },
  ];

  return {
    heading: t('heading'),
    slides: slides.map((slide, index) => ({
      ...slide,
      position: t('slidePosition', { current: index + 1, total: slides.length }),
    })),
    carouselLabel: t('carouselLabel'),
    previous: t('previous'),
    next: t('next'),
    cta: t('cta'),
    later: t('later'),
    dontShowAgain: t('dontShowAgain'),
  };
}
