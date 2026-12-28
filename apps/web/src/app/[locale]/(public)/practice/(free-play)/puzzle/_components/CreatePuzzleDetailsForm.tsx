'use client';

import { useMemo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { ChunkOption } from '@/lib/chunks/types';
import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';
import type { ThemeOption } from '@/lib/themes/types';

import { CreateDetailsForm } from '@/app/[locale]/(public)/practice/(free-play)/_components/CreateDetailsForm';
import { puzzleSlotToPayload } from '@/app/[locale]/(public)/practice/(free-play)/_lib/position-draft-payload';

import { createPuzzle } from '../_actions/createPuzzle';
import { clearDraft, readDraft, writeDraft } from '../_lib/draft-storage';
import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import { draftToSolutionMoves } from '../_lib/draft-to-solution-moves';
import { PuzzleSolutionReplay } from './PuzzleSolutionReplay';
import { PuzzleStepIndicator } from './PuzzleStepIndicator';

type Props = {
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
};

/**
 * Puzzle creation, step three and the last: title, description and tags under
 * a replay of the solution, and Publish. The frame is the position-memory
 * flow's too.
 */
export function CreatePuzzleDetailsForm({ availableThemes, availableChunks }: Props) {
  return (
    <CreateDetailsForm<PuzzleDraftV1>
      kind="puzzle"
      namespace="practice.puzzle"
      readSlot={readDraft}
      writeSlot={writeDraft}
      clearSlot={clearDraft}
      slotToPayload={puzzleSlotToPayload}
      firstStepPath="/practice/puzzle/new"
      previousStepPath="/practice/puzzle/new/solution"
      stepPath="/practice/puzzle/new/details"
      detailBasePath="/practice/puzzle"
      stepIndicator={<PuzzleStepIndicator flow="create" current="details" />}
      availableThemes={availableThemes}
      availableChunks={availableChunks}
      create={(slot, fields) =>
        createPuzzle({ ...fields, solutionMoves: draftToSolutionMoves(slot) })
      }
    >
      {(slot) => <PuzzleDraftReplay draft={slot} />}
    </CreateDetailsForm>
  );
}

/**
 * The draft's move count and solution replay. A component of its own so the
 * replay's `solutionMoves` is memoised on the draft and keeps its identity
 * across the frame's re-renders (every keystroke in the title) instead of being rebuilt.
 */
function PuzzleDraftReplay({ draft }: { draft: PuzzleDraftV1 }) {
  const t = useTranslations('practice.puzzle.preview');
  const solutionMoves = useMemo<PuzzleSolutionMove[]>(() => draftToSolutionMoves(draft), [draft]);

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t('moveCount', { count: draft.moves.length })}
      </p>

      <PuzzleSolutionReplay
        fen={draft.fen}
        solutionMoves={solutionMoves}
        showSectionTitle={false}
      />
    </>
  );
}
