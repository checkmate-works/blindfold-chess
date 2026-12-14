import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/app/[locale]/_lib/types';

import type { AndroidBetaInviteCopy } from './AndroidBetaInviteModal';

/**
 * Screenshots of the Android app, one set per language: the app follows the
 * phone's language, so a visitor reading the site in Spanish is shown the
 * screens they will get. Captured from the release build on an emulator at
 * 1080 px wide, cropped below the status bar and above the gesture bar, and
 * scaled to the size below.
 */
const SCREENSHOT_SIZE = { width: 540, height: 995 };
const screenshot = (screen: 'game' | 'dojo', locale: Locale) =>
  `/images/android-beta/app-${screen}-${locale}.webp`;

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
      image: { src: screenshot('game', locale), alt: t('slide1ImageAlt'), ...SCREENSHOT_SIZE },
    },
    {
      title: t('slide2Title'),
      body: t('slide2Body'),
      image: { src: screenshot('dojo', locale), alt: t('slide2ImageAlt'), ...SCREENSHOT_SIZE },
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
