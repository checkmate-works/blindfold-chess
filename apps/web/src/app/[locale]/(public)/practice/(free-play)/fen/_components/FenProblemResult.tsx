'use client';

import {
  ProblemRecreationSections,
  type ProblemResultProps,
} from '@/app/[locale]/(public)/practice/(free-play)/_components/ProblemRecreationSections';

/** The FEN drill's per-problem result: the shared recreation block, read from this module's namespace. */
export function FenProblemResult(props: ProblemResultProps) {
  return <ProblemRecreationSections namespace="practice.fen" {...props} />;
}
