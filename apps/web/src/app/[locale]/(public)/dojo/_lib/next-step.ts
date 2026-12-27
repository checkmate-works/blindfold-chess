import type { InterpolatingTranslator } from '@/i18n/translator';
import {
  type RankJourney,
  firstUndoneStep,
  isGameWinRequirement,
} from '@blindfold-chess/features/dojo-journey';
import { challengeNameKey } from '@blindfold-chess/features/dojo-ranks';

import { buildGuidePath, buildGuideStepHref, getRankGuide } from '@/lib/guides';

import { buildRequirementItems } from '@/app/[locale]/(public)/dojo/ranks/_lib/requirement-items';

/** What the next-step button says, the kind of step it is, and where it goes. */
export type NextStep = {
  readonly kind: 'guide' | 'challenge' | 'score' | 'exam' | 'game';
  readonly label: string;
  readonly href: string;
};

/**
 * What the player should do next on `journey`'s rank, as the app's
 * `nextStepOf` words and routes it.
 *
 * @description
 * The step is `firstUndoneStep(journey)` and nothing else, the function the
 * app uses too, so both point one account at the same step.
 *
 * - A guide page opens the guide at that very page. It reads "Read the
 *   guide" until a page of the rank's learn stage is done, and "Continue the
 *   guide" after.
 * - A challenge to try opens where its requirement row does.
 * - A requirement is worded and routed as its requirement row is.
 *
 * Undefined when every step is done: the rank is held, or its requirements
 * are met and it has not been granted yet.
 *
 * @param guidesPages The `guides` namespace's raw `pages` object.
 */
export function nextStepOf(
  journey: RankJourney,
  {
    locale,
    tDojo,
    tRanks,
    guidesPages,
  }: {
    locale: string;
    tDojo: InterpolatingTranslator;
    tRanks: InterpolatingTranslator;
    guidesPages: Record<string, unknown>;
  }
): NextStep | undefined {
  const step = firstUndoneStep(journey);
  if (!step) return undefined;

  switch (step.kind) {
    case 'guidePage': {
      const guide = getRankGuide(guidesPages, step.guideRank);
      const started = journey.stages.some(({ stage, done }) => stage === 'learn' && done > 0);
      return {
        kind: 'guide',
        label: tDojo(started ? 'nextStep.guideContinue' : 'nextStep.guideStart'),
        href: guide
          ? buildGuideStepHref(locale, step.guideRank, guide, step.page)
          : buildGuidePath(locale, step.guideRank, { kind: 'root' }),
      };
    }
    case 'challenge': {
      const { menuType, leaderboardKey } = step;
      const [item] = buildRequirementItems(
        [{ type: 'challenge_score', menuType, leaderboardKey, minScore: 0 }],
        locale,
        tRanks
      );
      return {
        kind: 'challenge',
        label: tDojo('nextStep.challenge', {
          // ranks.challengeNames.square_colors, ranks.challengeNames.coordinate_quiz_white, …
          challengeName: tRanks(`challengeNames.${challengeNameKey(menuType, leaderboardKey)}`),
        }),
        href: item?.href ?? `/${locale}/practice`,
      };
    }
    case 'requirement': {
      const { requirement } = step;
      const [item] = buildRequirementItems([requirement], locale, tRanks);
      if (!item) return undefined;
      return {
        kind:
          requirement.type === 'exam_problem'
            ? 'exam'
            : isGameWinRequirement(requirement)
              ? 'game'
              : 'score',
        label: item.label,
        href: item.href ?? `/${locale}/dojo/ranks/${journey.rank}`,
      };
    }
  }
}
