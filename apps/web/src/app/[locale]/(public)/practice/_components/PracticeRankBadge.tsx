'use client';

import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';

import { BeltRankBadge } from '@/app/[locale]/(public)/dojo/_components/BeltRankBadge';
import { usePracticeViewer } from '@/app/[locale]/(public)/practice/_components/practice-viewer';

/**
 * A practice card's rank badge. On the practice list it opens the rank's
 * introduction over the list, as the app's rank pill does: the list is where
 * a reader first meets a rank's name, so "what is 5kyu?" is answered where
 * it is asked. Anywhere else (a module's related practice) it is the usual
 * link to the rank's page.
 */
export function PracticeRankBadge({
  slug,
  label,
  locale,
  pressLabel,
}: {
  readonly slug: RankSlug;
  readonly label: string;
  readonly locale: string;
  /** The button's accessible name on the list ("About 5th Kyū"). */
  readonly pressLabel: string;
}) {
  const viewer = usePracticeViewer();
  return (
    <BeltRankBadge
      slug={slug}
      label={label}
      locale={locale}
      onPress={viewer ? () => viewer.openRankSheet(slug) : undefined}
      pressLabel={viewer ? pressLabel : undefined}
    />
  );
}
