'use client';

import {
  type RankSlug,
  type RankStanding,
  rankStanding,
} from '@blindfold-chess/features/dojo-ranks';

import { usePracticeViewer } from '@/app/[locale]/(public)/practice/_components/practice-viewer';

const STANDING_CLASSES: Record<RankStanding, string> = {
  achieved: 'bg-success-soft text-success-soft-foreground',
  next: 'bg-info-soft text-info-soft-foreground',
  locked: 'bg-muted text-muted-foreground',
};

/**
 * Where the viewer stands on `slug` — earned, next or not yet — as the pill
 * the app's rank sheet shows beside the rank's name. Drawn once the viewer
 * is known (a guest at once, as holding no rank), and nothing before.
 */
export function RankStandingPill({
  slug,
  labels,
}: {
  readonly slug: RankSlug;
  /** The words for each standing (`dojo.status.*`). */
  readonly labels: Readonly<Record<RankStanding, string>>;
}) {
  const standing = usePracticeViewer()?.standing;
  if (standing === undefined) return null;

  const value = rankStanding(slug, standing?.highest ?? undefined);
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STANDING_CLASSES[value]}`}
    >
      {labels[value]}
    </span>
  );
}
