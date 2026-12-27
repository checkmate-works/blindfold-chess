'use client';

import {
  type JourneyStage,
  type StageCount,
  singleExamOutcome,
} from '@blindfold-chess/features/dojo-journey';
import {
  type EarnedRankSlug,
  MUKYU_SLUG,
  nextRankSlug,
} from '@blindfold-chess/features/dojo-ranks';

import { BeltBadge } from '@/app/[locale]/(public)/dojo/_components/BeltBadge';
import { usePracticeStanding } from '@/app/[locale]/(public)/practice/_components/practice-viewer';
import { ListRow, ListSection } from '@/app/[locale]/_components/AppList';

/** What {@link DojoEntry} is drawn from, prepared on the server. */
export type DojoEntryContent = {
  readonly href: string;
  /** "Dojo". */
  readonly title: string;
  /** "Next goal: 5th Kyū", for every rank there is to aim for. */
  readonly goals: Readonly<Record<EarnedRankSlug, string>>;
  /** The line once the last rank is held. */
  readonly allAchieved: string;
  readonly stages: Readonly<Record<JourneyStage, string>>;
  /** "{done} / {total}", placeholders left in. */
  readonly count: string;
  readonly examPassed: string;
  readonly examNotPassed: string;
  /** Where a visitor with no record stands in 5kyu: the start of its first stage. */
  readonly guestStage: StageCount | null;
};

/** A stage and its value, as the dojo's stage cells word them ("Learn 2 / 5"). */
function stageText(stage: StageCount, content: DojoEntryContent): string {
  const exam = singleExamOutcome(stage);
  const value =
    exam === null
      ? content.count.replace('{done}', String(stage.done)).replace('{total}', String(stage.total))
      : exam === 'passed'
        ? content.examPassed
        : content.examNotPassed;
  return `${content.stages[stage.stage]} ${value}`;
}

/**
 * The way into the dojo over the practice list's chips, as the app's file of
 * the same name draws it: one row with the next goal's belt, and under
 * "Dojo" the rank to aim for and how far the stage in progress is.
 *
 * @description
 * On a phone the site's bottom tabs have Practice and not the dojo, so this
 * row is the way there that needs no menu.
 *
 * The row is named after the dojo, not after the goal, so that it has
 * something to show to every player: once 1dan is held there is no next
 * goal, and only the line under the name changes to say so.
 *
 * The page is static, so its HTML has the row with a placeholder for the
 * line and the unranked badge; both are filled in once the viewer is known
 * (a guest at once), without the row changing its height. The row links to
 * the dojo from the start.
 */
export function DojoEntry({ content }: { readonly content: DojoEntryContent }) {
  const standing = usePracticeStanding();
  const known = standing !== undefined;
  const next = nextRankSlug(standing?.highest ?? undefined);
  const stage = standing ? standing.nextStage : content.guestStage;
  const line = next
    ? [content.goals[next], stage && stageText(stage, content)].filter(Boolean).join(' · ')
    : content.allAchieved;

  return (
    <ListSection>
      <ListRow
        href={content.href}
        testId="practice-dojo"
        leading={<BeltBadge slug={known ? (next ?? '1dan') : MUKYU_SLUG} />}
        title={content.title}
        subtitle={
          known ? (
            line
          ) : (
            <span
              aria-hidden="true"
              className="inline-block h-[11px] w-3/5 rounded-sm bg-muted align-middle motion-safe:animate-pulse"
            />
          )
        }
      />
    </ListSection>
  );
}
