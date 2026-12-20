import type { ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';

import { BELT_COLOR_HEX, MUKYU_SLUG, type RankSlug } from '@blindfold-chess/features/dojo-ranks';

import { BeltBadge } from './BeltBadge';

/**
 * One rank as a card, as the app's `RankGoalCard`: a band in its belt
 * colour along the top, the badge, the rank's name under its caption ("Next
 * goal"), what the rank certifies, then `children` (the stage progress).
 * The top band of mukyu, whose belt is white, is the border colour instead.
 */
export async function RankGoalCard({
  locale,
  slug,
  eyebrow,
  achieved = false,
  trailing,
  headingId,
  children,
}: {
  locale: string;
  slug: RankSlug;
  /** A caption above the rank's name ("Next goal"). */
  eyebrow?: string;
  /** Adds the "Earned" pill, for the card shown once every rank is held. */
  achieved?: boolean;
  /**
   * Drawn where the "Earned" pill goes, for a pill that depends on the
   * viewer and so is drawn on the client (the practice list's rank sheet).
   */
  trailing?: ReactNode;
  /** An id for the rank's name, for a dialog the card fills to be named by. */
  headingId?: string;
  children?: ReactNode;
}) {
  const [t, tRanks] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'ranks' }),
  ]);

  return (
    <div
      className="space-y-4 rounded-xl border border-t-4 border-border bg-card p-4"
      style={slug === MUKYU_SLUG ? undefined : { borderTopColor: BELT_COLOR_HEX[slug] }}
      data-testid={`rank-goal-card-${slug}`}
    >
      <div className="flex items-center gap-4">
        <BeltBadge slug={slug} size={40} />
        <div className="min-w-0 flex-1 space-y-0.5">
          {/* Hidden at `lg`, where the dojo puts the same words over the card
              as its column's heading, level with the heading of the column
              beside it. */}
          {eyebrow && (
            <p className="text-xs font-bold text-muted-foreground lg:hidden">{eyebrow}</p>
          )}
          <h2 id={headingId} className="text-xl font-bold text-foreground">
            {tRanks(`rankNames.${slug}`)}
          </h2>
        </div>
        {achieved && (
          <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success-soft-foreground">
            {t('status.achieved')}
          </span>
        )}
        {trailing}
      </div>
      <p className="text-sm leading-[21px] text-foreground">
        {/* ranks.detail.criteriaDescriptions.<slug> — mukyu, 5kyu, …, 1dan */}
        {tRanks(`detail.criteriaDescriptions.${slug}`)}
      </p>
      {children}
    </div>
  );
}
