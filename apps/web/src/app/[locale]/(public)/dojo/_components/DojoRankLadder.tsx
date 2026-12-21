import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import {
  BELT_COLOR_HEX,
  EARNED_RANK_SLUGS,
  type RankSlug,
  achievedRankCount,
  rankStanding,
} from '@blindfold-chess/features/dojo-ranks';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { BELT_TINT_BG_CLASSES, beltTintVars } from './belt-style';

/**
 * The current rank over the ladder from 5kyu to 1dan, as the app's dojo tab
 * opens: one segment per rank, filled in its belt colour once earned, a
 * wash of it for the next goal, grey beyond. Each segment and its name is a
 * link to that rank's page, read out as the rank and its standing; the
 * progress is read from the "0 / 6" count beside the current rank, so the
 * bar is not announced twice. A segment is at least 44px tall, so it is a
 * comfortable target on a phone.
 */
export async function DojoRankLadder({
  locale,
  highest,
}: {
  locale: string;
  highest: RankSlug | undefined;
}) {
  const [t, tRanks] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'ranks' }),
  ]);
  const done = achievedRankCount(highest);
  const total = EARNED_RANK_SLUGS.length;
  // ranks.rankNames.<slug> — mukyu, 5kyu, 4kyu, 3kyu, 2kyu, 1kyu, 1dan
  const currentName = tRanks(`rankNames.${highest ?? 'mukyu'}`);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-xs font-bold text-muted-foreground">{t('currentRank')}</span>
          <span className="text-lg font-bold text-foreground" data-testid="dojo-current-rank">
            {currentName}
          </span>
        </div>
        <span
          role="progressbar"
          aria-label={t('currentRank')}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-valuetext={t('rankProgressValue', { rank: currentName, done, total })}
          className="text-xs tabular-nums text-muted-foreground"
        >
          {t('rankProgress', { done, total })}
        </span>
      </div>
      <ol className="flex gap-1">
        {EARNED_RANK_SLUGS.map((slug) => {
          const standing = rankStanding(slug, highest);
          const name = tRanks(`rankNames.${slug}`);
          const isCurrent = slug === highest;
          return (
            <li key={slug} className="min-w-0 flex-1">
              <Link
                href={`/${locale}/dojo/ranks/${slug}`}
                data-testid={`dojo-ladder-${slug}`}
                // dojo.status.achieved, dojo.status.next, dojo.status.locked
                aria-label={`${name}, ${t(`status.${standing}`)}`}
                style={beltTintVars(slug)}
                className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-1 transition-colors hover:bg-muted ${FOCUS_RING_CLASSES}`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-full rounded-full ${
                    standing === 'next'
                      ? BELT_TINT_BG_CLASSES
                      : standing === 'locked'
                        ? 'bg-muted'
                        : ''
                  }`}
                  style={
                    standing === 'achieved' ? { backgroundColor: BELT_COLOR_HEX[slug] } : undefined
                  }
                />
                <span
                  aria-hidden="true"
                  className={`max-w-full truncate text-xs ${
                    isCurrent ? 'font-bold text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {name}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
