import { getTranslations } from 'next-intl/server';

import { CorrectMark } from '@/app/_components/ToneIcons';
import {
  EARNED_RANK_SLUGS,
  type RankSlug,
  rankStanding,
} from '@blindfold-chess/features/dojo-ranks';

import { ListRow, ListSection } from '@/app/[locale]/_components/AppList';

import { BeltBadge } from './BeltBadge';

/**
 * The road to black belt: every rank from 5kyu to 1dan as one row, with its
 * badge, its name and what it certifies, each opening the rank's page. An
 * earned rank's row ends in the done mark, as a met requirement's does; the
 * next rank and those after it keep their word ("Next", "Not yet").
 */
export async function RankJourneyList({
  locale,
  highest,
  tourId,
}: {
  locale: string;
  highest: RankSlug | undefined;
  tourId?: string;
}) {
  const [t, tRanks] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'ranks' }),
  ]);

  return (
    <ListSection title={t('journeyTitle')} tourId={tourId}>
      {EARNED_RANK_SLUGS.map((slug) => {
        const standing = rankStanding(slug, highest);
        const name = tRanks(`rankNames.${slug}`);
        const criteria = tRanks(`detail.criteriaDescriptions.${slug}`);
        // dojo.status.achieved, dojo.status.next, dojo.status.locked
        const status = t(`status.${standing}`);
        const earned = standing === 'achieved';
        return (
          <ListRow
            key={slug}
            testId={`dojo-rank-${slug}`}
            href={`/${locale}/dojo/ranks/${slug}`}
            leading={<BeltBadge slug={slug} />}
            title={name}
            subtitle={criteria}
            value={earned ? undefined : status}
            trailing={earned ? <CorrectMark size={22} /> : undefined}
            ariaLabel={`${name}, ${criteria}, ${status}`}
          />
        );
      })}
    </ListSection>
  );
}
