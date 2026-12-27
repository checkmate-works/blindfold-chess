import { getTranslations } from 'next-intl/server';

import { getOpeningDisplayName } from '@/app/[locale]/(public)/topics/openings/_lib/get-opening-display-name';
import type { Locale } from '@/app/[locale]/_lib/types';

/** The translated words of a published game's card (`SharedGameListCard`). */
export type SharedGameCardLabels = {
  aiReviewedBadge: string;
  /** The colour the player had. */
  color: { white: string; black: string };
  /** An opening's name in the page's language, from its slug and English name. */
  openingName: (slug: string, fallbackName: string) => string;
  justNow: string;
  /** Stands in for the author of a game with none to show. */
  anonymous: string;
};

/** Read once per list and handed to each of its cards. */
export async function getSharedGameCardLabels(locale: Locale): Promise<SharedGameCardLabels> {
  const [t, tPlay, tOpeningNames, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: 'sharedGames' }),
    getTranslations({ locale, namespace: 'play' }),
    getTranslations({ locale, namespace: 'topics.openings.names' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);
  return {
    aiReviewedBadge: t('list.aiReviewedBadge'),
    color: { white: tPlay('playerColor.white'), black: tPlay('playerColor.black') },
    openingName: (slug, fallbackName) => getOpeningDisplayName(tOpeningNames, slug, fallbackName),
    justNow: t('detail.justNow'),
    anonymous: tCommon('anonymousUser'),
  };
}
