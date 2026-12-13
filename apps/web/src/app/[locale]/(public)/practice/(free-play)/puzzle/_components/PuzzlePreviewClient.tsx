'use client';

import { useMemo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { ChunkOption } from '@/lib/chunks/types';
import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';
import type { ThemeOption } from '@/lib/themes/types';

import { publishPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/publishPositionDraft';
import { CreateDraftPreview } from '@/app/[locale]/(public)/practice/(free-play)/_components/CreateDraftPreview';

import { createPuzzle } from '../_actions/createPuzzle';
import { clearDraft, readDraft } from '../_lib/draft-storage';
import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import { draftToSolutionMoves } from '../_lib/draft-to-solution-moves';
import { PuzzleSolutionReplay } from './PuzzleSolutionReplay';
import { PuzzleStepIndicator } from './PuzzleStepIndicator';

type Props = {
  /** Tag catalog used to resolve the draft's persisted theme/chunk IDs into
   * display labels for the read-only preview tag list. */
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
};

/**
 * Read-only preview of a puzzle (title, description, tags, solution replay)
 * shown after the solution step, and the publish.
 *
 * A slot attached to a saved draft is published through the draft (the
 * server publishes the content it holds and deletes the draft); an
 * unattached slot is created from its own fields as before drafts existed.
 * "Back to edit" keeps the page's `?draft=`.
 */
export function PuzzlePreviewClient({ availableThemes, availableChunks }: Props) {
  return (
    <CreateDraftPreview<PuzzleDraftV1>
      namespace="practice.puzzle.preview"
      readDraft={readDraft}
      clearDraft={clearDraft}
      fallbackPath="/practice/puzzle/new"
      // `/new/solution` is the immediately-prior step in the position →
      // solution → preview flow, and rehydrates from the same draft.
      backPath="/practice/puzzle/new/solution"
      detailBasePath="/practice/puzzle"
      stepIndicator={<PuzzleStepIndicator flow="create" current="preview" />}
      availableThemes={availableThemes}
      availableChunks={availableChunks}
      create={(draft, fields) =>
        createPuzzle({ ...fields, solutionMoves: draftToSolutionMoves(draft) })
      }
      publish={(link) =>
        publishPositionDraft({ id: link.draftId, kind: 'puzzle', baseRevision: link.revision })
      }
      draftKind="puzzle"
    >
      {(draft) => <PuzzleDraftReplay draft={draft} />}
    </CreateDraftPreview>
  );
}

/**
 * The draft's move count and solution replay. A component of its own so the
 * replay's `solutionMoves` is memoised on the draft and keeps its identity
 * across the frame's re-renders (pending, error) instead of being rebuilt.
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
