'use client';

import { BoardFrame } from '@/app/_components';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import { CreateDetailsForm } from '@/app/[locale]/(public)/practice/(free-play)/_components/CreateDetailsForm';
import { memorySlotToPayload } from '@/app/[locale]/(public)/practice/(free-play)/_lib/position-draft-payload';

import { createPosition } from '../_actions/createPosition';
import { clearDraft, readDraft, writeDraft } from '../_lib/draft-storage';
import type { PositionMemoryDraftV1 } from '../_lib/draft-storage';
import { PositionMemoryStepIndicator } from './PositionMemoryStepIndicator';
import { PositionDetailBoard } from './single-position/PositionDetailBoard';

type Props = {
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
};

/**
 * Position-memory creation, step two and the last: title, description and
 * tags, and Publish. The frame is the puzzle flow's too; a position-memory
 * entry has no solution moves, so the preview is a static board, seen from
 * the FEN's active color, exactly as every downstream surface (detail peek,
 * memorize, recreate) renders it.
 */
export function CreatePositionDetailsForm({ availableThemes, availableChunks }: Props) {
  return (
    <CreateDetailsForm<PositionMemoryDraftV1>
      kind="memory"
      namespace="practice.positionMemory"
      readSlot={readDraft}
      writeSlot={writeDraft}
      clearSlot={clearDraft}
      slotToPayload={memorySlotToPayload}
      firstStepPath="/practice/position-memory/new"
      previousStepPath="/practice/position-memory/new"
      stepPath="/practice/position-memory/new/details"
      detailBasePath="/practice/position-memory"
      stepIndicator={<PositionMemoryStepIndicator current="details" />}
      availableThemes={availableThemes}
      availableChunks={availableChunks}
      create={(_slot, fields) => createPosition(fields)}
    >
      {(slot) => (
        <BoardFrame>
          <PositionDetailBoard fen={slot.fen} flipped={isBlackToMoveFromFen(slot.fen)} />
        </BoardFrame>
      )}
    </CreateDetailsForm>
  );
}
