import type { Locale } from '@/app/[locale]/_lib/types';

export type AppStoreBadge = {
  readonly src: string;
  readonly width: number;
  readonly height: number;
};

/**
 * Apple's official "Download on the App Store" badge, per page language.
 *
 * The files are Apple's own art, served from `public/badges/`. Apple's terms
 * fix the colour, the wording and the aspect ratio, and put the floor for the
 * on-screen height at 40px — so every place that draws one sizes it by height
 * (`h-10` or more) and lets the width follow. The wording follows the language
 * of the page: an English page never shows the Japanese badge. The width
 * differs per language (the Japanese badge is narrower); the numbers below are
 * each file's own `viewBox`.
 *
 * Typed `Record<Locale, …>` so adding a locale to `SUPPORTED_LOCALES` without
 * adding its badge is a compile-time error rather than a missing image.
 */
export const APP_STORE_BADGES = {
  en: { src: '/badges/app-store-download-en.svg', width: 120, height: 40 },
  ja: { src: '/badges/app-store-download-ja.svg', width: 109, height: 40 },
  es: { src: '/badges/app-store-download-es.svg', width: 120, height: 40 },
  'pt-BR': { src: '/badges/app-store-download-pt-BR.svg', width: 120, height: 40 },
} as const satisfies Record<Locale, AppStoreBadge>;

/**
 * The badge whose file `src` points at, or `undefined` for any other image.
 *
 * Markdown bodies (announcements, articles) reference a badge by its path,
 * and the renderer needs to know it is one: the generic image frames are
 * sized for screenshots and diagrams and would blow a 120×40 badge up to the
 * full column width.
 */
export function findAppStoreBadge(src: string): AppStoreBadge | undefined {
  return Object.values(APP_STORE_BADGES).find((badge) => badge.src === src);
}
