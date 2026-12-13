'use client';

import { BoardFrame } from '@/app/_components';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import { publishPositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/publishPositionDraft';
import { CreateDraftPreview } from '@/app/[locale]/(public)/practice/(free-play)/_components/CreateDraftPreview';

import { createPosition } from '../_actions/createPosition';
import { clearDraft, readDraft } from '../_lib/draft-storage';
import type { PositionMemoryDraftV1 } from '../_lib/draft-storage';
import { PositionMemoryStepIndicator } from './PositionMemoryStepIndicator';
import { PositionDetailBoard } from './single-position/PositionDetailBoard';

type Props = {
  /** Tag catalog used to resolve the draft's persisted theme/chunk IDs into
   * display labels for the read-only preview tag list. */
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
};

/**
 * Read-only preview of a position-memory draft (title, description, board,
 * tags) shown between the authoring form and the publish. Same frame as the
 * puzzle flow's `PuzzlePreviewClient`, minus the solution replay — a
 * position-memory entry has no solution moves, so the board is rendered
 * statically. The board orientation is derived from the FEN's active color,
 * exactly as every downstream surface (detail peek, memorize, recreate)
 * renders it.
 *
 * A slot attached to a saved draft is published through the draft (the
 * server publishes the content it holds and deletes the draft); an
 * unattached slot is created from its own fields as before drafts existed.
 */
export function PositionMemoryPreviewClient({ availableThemes, availableChunks }: Props) {
  return (
    <CreateDraftPreview<PositionMemoryDraftV1>
      namespace="practice.positionMemory.preview"
      readDraft={readDraft}
      clearDraft={clearDraft}
      fallbackPath="/practice/position-memory/new"
      // The form is the only step before this one.
      backPath="/practice/position-memory/new"
      detailBasePath="/practice/position-memory"
      stepIndicator={<PositionMemoryStepIndicator current="preview" />}
      availableThemes={availableThemes}
      availableChunks={availableChunks}
      create={(_draft, fields) => createPosition(fields)}
      publish={(link) =>
        publishPositionDraft({ id: link.draftId, kind: 'memory', baseRevision: link.revision })
      }
      draftKind="memory"
    >
      {(draft) => (
        <BoardFrame>
          <PositionDetailBoard fen={draft.fen} flipped={isBlackToMoveFromFen(draft.fen)} />
        </BoardFrame>
      )}
    </CreateDraftPreview>
  );
}
