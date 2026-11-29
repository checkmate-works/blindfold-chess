import type { PracticeCompleteLabels } from './practice-complete-types';

/**
 * Returns the common labels shared across most PracticeComplete usages.
 *
 * Includes: practiceComplete, score, tryAgain, morePractice, relatedLearning.
 * Each ResultClient can spread these and override or extend as needed.
 */
export function getCommonPracticeCompleteLabels(
  tPractice: (key: string) => string
): Pick<
  PracticeCompleteLabels,
  'practiceComplete' | 'score' | 'tryAgain' | 'morePractice' | 'relatedLearning'
> {
  return {
    practiceComplete: tPractice('practiceComplete'),
    score: tPractice('result'),
    tryAgain: tPractice('tryAgain'),
    morePractice: tPractice('changeSettings'),
    relatedLearning: tPractice('relatedLearning'),
  };
}

/**
 * The labels of the piece-recreation result screens (FEN practice and
 * position memory): the progress heading, the correct / incorrect / missing /
 * extra breakdown and the per-problem detail list. `t` is the module's own
 * translator (`practice.fen`, `practice.positionMemory`), whose messages
 * carry the same key names in each.
 */
export function getRecreationResultLabels(
  t: (key: string) => string
): Pick<
  PracticeCompleteLabels,
  | 'recreationProgress'
  | 'correct'
  | 'incorrect'
  | 'missing'
  | 'extra'
  | 'extraDescription'
  | 'problemDetails'
  | 'problem'
  | 'original'
  | 'yourRecreation'
  | 'skipped'
> {
  return {
    recreationProgress: t('recreationProgress'),
    correct: t('correct'),
    incorrect: t('incorrect'),
    missing: t('missing'),
    extra: t('extra'),
    extraDescription: t('extraDescription'),
    problemDetails: t('problemDetails'),
    problem: t('problem'),
    original: t('original'),
    yourRecreation: t('yourRecreation'),
    skipped: t('skipped'),
  };
}
