import { Fragment } from 'react';

import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { CorrectMark } from '@/app/_components/ToneIcons';
import {
  type JourneyStage,
  type RankJourney,
  currentStage,
  singleExamOutcome,
} from '@blindfold-chess/features/dojo-journey';
import { HiChevronRight } from 'react-icons/hi2';

import { PRACTICE_RANK_PARAM } from '@/app/[locale]/(public)/practice/_lib/practice-rank-filter';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import {
  BELT_TINT_BG_CLASSES,
  BELT_TINT_HOVER_CLASSES,
  BELT_TINT_TEXT_CLASSES,
  beltTintVars,
} from './belt-style';

/**
 * Where a stage cell leads on the web: the stage's whole list, as in the
 * app, so the player sees what in it is done and picks what to do.
 *
 * - **Learn**: the guide index (`/dojo/guides`). The stage can span two
 *   guides (5kyu reads the unranked guide and its own), so there is no
 *   single guide to open.
 * - **Practice**: the practice list, narrowed to the rank, as in the app.
 * - **Exam**: the rank's page, whose requirements are the exam.
 */
function stageHref(stage: JourneyStage, journey: RankJourney, locale: string): string {
  switch (stage) {
    case 'learn':
      return `/${locale}/dojo/guides`;
    case 'practice':
      return `/${locale}/practice?${PRACTICE_RANK_PARAM}=${journey.rank}`;
    case 'exam':
      return `/${locale}/dojo/ranks/${journey.rank}`;
  }
}

/**
 * How far the player is through one rank, as the app's `RankStageProgress`
 * draws it: one cell per stage side by side (learn, practice, exam), each a
 * link, with a chevron on the line between two cells because the stages go
 * in that order.
 *
 * A stage's value is "n / N", except an exam of one requirement, which is
 * passed or not. A finished stage shows its value in the success colour
 * after the done mark. On the rank being worked towards, the stage the next
 * step belongs to is washed in the belt's tint. Each cell is read out as
 * the stage's name followed by its value ("Learn 2 / 5"); the chevrons are
 * hidden from screen readers, which hear the stages in order anyway.
 */
export async function RankStageProgress({
  locale,
  journey,
}: {
  locale: string;
  journey: RankJourney;
}) {
  const t = await getTranslations({ locale, namespace: 'dojo' });
  const current = journey.standing === 'next' ? currentStage(journey) : undefined;

  return (
    <div
      className="flex overflow-hidden rounded-lg border border-border"
      style={beltTintVars(journey.rank)}
      data-testid={`stage-progress-${journey.rank}`}
    >
      {journey.stages.map((count, index) => {
        const { stage, done, total } = count;
        const isCurrent = stage === current;
        const finished = done >= total;
        // dojo.stages.learn, dojo.stages.practice, dojo.stages.exam
        const name = t(`stages.${stage}`);
        const exam = singleExamOutcome(count);
        const value =
          exam === null
            ? t('rankProgress', { done, total })
            : t(exam === 'passed' ? 'stageExamPassed' : 'stageExamNotPassed');
        return (
          <Fragment key={stage}>
            {index > 0 && (
              // A zero-width slot on the line between two cells, so the
              // chevron adds no width and the cells keep equal thirds.
              <span
                aria-hidden="true"
                className="relative z-10 flex w-0 items-center justify-center"
              >
                <span className="absolute flex size-4 items-center justify-center rounded-full bg-card">
                  <HiChevronRight className="size-3 text-muted-foreground" />
                </span>
              </span>
            )}
            <Link
              href={stageHref(stage, journey, locale)}
              aria-label={`${name} ${value}`}
              data-testid={`stage-${stage}`}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 transition-colors ${BELT_TINT_HOVER_CLASSES} ${FOCUS_RING_CLASSES} ${
                index > 0 ? 'border-l border-border' : ''
              } ${isCurrent ? BELT_TINT_BG_CLASSES : ''}`}
            >
              <span
                className={`text-xs font-semibold ${isCurrent ? BELT_TINT_TEXT_CLASSES : 'text-muted-foreground'}`}
              >
                {name}
              </span>
              <span className="flex items-center gap-1">
                {finished && <CorrectMark size={16} />}
                <span
                  className={`text-sm font-bold tabular-nums ${
                    finished
                      ? 'text-success'
                      : isCurrent
                        ? BELT_TINT_TEXT_CLASSES
                        : 'text-foreground'
                  }`}
                >
                  {value}
                </span>
              </span>
            </Link>
          </Fragment>
        );
      })}
    </div>
  );
}
