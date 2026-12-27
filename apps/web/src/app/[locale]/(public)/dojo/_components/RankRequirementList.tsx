import { getTranslations } from 'next-intl/server';

import { CorrectMark } from '@/app/_components/ToneIcons';
import {
  type RankJourney,
  type RequirementKind,
  requirementKind,
} from '@blindfold-chess/features/dojo-journey';
import type { IconType } from 'react-icons';
import { IoFlagOutline, IoSchoolOutline, IoStopwatchOutline } from 'react-icons/io5';

import { buildRequirementItems } from '@/app/[locale]/(public)/dojo/ranks/_lib/requirement-items';
import { ListIcon, ListRow, ListSection } from '@/app/[locale]/_components/AppList';

const KIND_ICON: Record<RequirementKind, IconType> = {
  exam: IoSchoolOutline,
  game: IoFlagOutline,
  score: IoStopwatchOutline,
};

/**
 * What a rank asks for, one row per requirement, as the app's
 * `RankRequirementList`: the leading icon tells the kind of requirement (a
 * challenge, an exam problem, a won game) and the done mark at the row's end
 * says it is met. A challenge not passed yet that has a best score says how
 * far it is from the bar ("Best 38 / needed 40") in place of the hint to
 * take it.
 *
 * The rows are the exam stage of the rank's journey, so a row is met exactly
 * when that stage counts it. Each row opens where the requirement is met
 * (`buildRequirementItems`: the challenge, the exam problem, the game setup).
 */
export async function RankRequirementList({
  locale,
  journey,
  tourId,
}: {
  locale: string;
  journey: RankJourney;
  tourId?: string;
}) {
  const [t, tRanks] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'ranks' }),
  ]);
  const rows = journey.steps.flatMap((step) => (step.kind === 'requirement' ? [step] : []));
  const items = buildRequirementItems(
    rows.map((row) => row.requirement),
    locale,
    tRanks
  );

  return (
    <ListSection title={t('requirementsTitle')} tourId={tourId}>
      {rows.map(({ requirement, done, bestScore }, index) => {
        const item = items[index]!;
        const kind = requirementKind(requirement);
        const hint = { exam: t('examHint'), game: item.note, score: t('challengeHint') }[kind];
        const subtitle = done
          ? t('met')
          : requirement.type === 'challenge_score' && bestScore !== undefined
            ? t('bestOfRequired', { best: bestScore, required: requirement.minScore })
            : hint;
        const Icon = KIND_ICON[kind];
        return (
          <ListRow
            key={index}
            testId={`requirement-${journey.rank}-${index}`}
            href={item.href ?? `/${locale}/dojo/ranks/${journey.rank}`}
            leading={
              <ListIcon>
                <Icon className="size-[18px]" />
              </ListIcon>
            }
            title={item.label}
            subtitle={subtitle}
            trailing={done ? <CorrectMark size={22} label={t('met')} /> : undefined}
          />
        );
      })}
    </ListSection>
  );
}
