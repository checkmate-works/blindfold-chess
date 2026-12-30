'use client';

import {
  ProblemRecreationSections,
  type ProblemResultProps,
} from '@/app/[locale]/(public)/practice/(free-play)/_components/ProblemRecreationSections';

/**
 * Position memory's per-problem result: the shared recreation block under
 * position memory's labels.
 */
export function PositionMemoryProblemResult(props: ProblemResultProps) {
  return <ProblemRecreationSections namespace="practice.positionMemory" {...props} />;
}
