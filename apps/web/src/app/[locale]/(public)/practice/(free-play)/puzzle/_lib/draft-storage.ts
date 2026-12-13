import { isStringArray } from '@blindfold-chess/features/common';
import type { PieceColor } from '@blindfold-chess/types';

import type { EditorTab } from '../../_lib/board-editor-constants';
import {
  clearSessionDraft,
  hasCommonDraftFields,
  hasOptionalDraftLink,
  hasOptionalTagFields,
  readSessionDraft,
  writeSessionDraft,
} from '../../_lib/session-draft-store';

/**
 * The puzzle creation **hand-off slot**: a sessionStorage slot that carries
 * the form between `/practice/puzzle/new` and its later steps
 * (`/new/solution`, `/new/preview`). Single slot per browser — only one
 * puzzle is authored at a time on this device. The slot name uses the
 * project's `blindfold_chess_` prefix (see sibling `session-storage-keys.ts`
 * in `practice/_lib/`) to keep the devtools storage inspector consistent.
 *
 * Not to be confused with a *draft*: in the authoring flows "draft" means the
 * unpublished work a signed-in author saved on the server (a
 * `position_drafts` row), which survives closing the tab and can be continued
 * on another device. This slot is tab-local scratch space that only moves the
 * form between steps; when the author has saved a draft, the slot also
 * carries its `draftId` / `draftRevision`.
 *
 * Distinct from `puzzle_result_${positionId}`: that key is UUID-keyed per
 * already-saved puzzle, whereas the slot has no positionId yet.
 */
export const DRAFT_STORAGE_KEY = 'blindfold_chess_puzzle_draft';

/**
 * Schema-versioned hand-off slot payload. `version: 1` is the only currently
 * recognized schema; `readDraft` rejects any other version as corrupt and
 * clears the slot. Bumping the version is a deliberate breaking change —
 * in-flight slots are sacrificed at upgrade time — and the slot is also read
 * by hooks the edit flow shares (`use-puzzle-solution-step` and friends), so
 * new information is added as optional fields instead of reshaping it.
 *
 * `themeIds` and `chunkIds` were added after the initial release. They
 * remain optional so existing v1 slots (written before the picker
 * landed) continue to hydrate cleanly with no tags rather than being
 * silently discarded mid-author.
 *
 * `forkedFromId` was added when GitHub-style fork support landed. It is
 * optional for the same reason — pre-fork slots must continue to hydrate.
 * Validated server-side at create time via `validateForkSource`, so the
 * client never has to trust this value.
 *
 * `draftId` / `draftRevision` link the slot to a server-side draft once the
 * author has saved one, optional for the same reason. A slot that carries a
 * `draftId` is restored only when the page's `?draft=` names the same id;
 * without `?draft=` only a slot with no `draftId` is restored. Otherwise a
 * tab that opened draft A could pick up the leftovers of draft B (or of a
 * draft already published) and overwrite one with the other on the next
 * save.
 */
export type PuzzleDraftV1 = {
  version: 1;
  fen: string;
  title: string;
  description: string;
  moves: string[];
  notes: string[];
  activeTab: EditorTab;
  sideToMove: PieceColor;
  flipped: boolean;
  userFlipped: boolean;
  themeIds?: string[];
  chunkIds?: string[];
  forkedFromId?: string;
  draftId?: string;
  draftRevision?: number;
};

function isPuzzleDraftV1(value: unknown): value is PuzzleDraftV1 {
  if (value === null || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (!hasCommonDraftFields(v)) return false;
  if (!isStringArray(v.moves)) return false;
  if (!isStringArray(v.notes)) return false;
  if (v.sideToMove !== 'w' && v.sideToMove !== 'b') return false;
  if (typeof v.userFlipped !== 'boolean') return false;
  if (!hasOptionalTagFields(v)) return false;
  if (!hasOptionalDraftLink(v)) return false;
  return true;
}

/**
 * Read the hand-off slot from sessionStorage. Returns `null` (clearing the
 * slot on any corrupt payload) per `readSessionDraft`'s contract.
 */
export function readDraft(): PuzzleDraftV1 | null {
  return readSessionDraft(DRAFT_STORAGE_KEY, isPuzzleDraftV1);
}

/**
 * Write the hand-off slot. Returns `false` (caller surfaces an error and must not
 * navigate) per `writeSessionDraft`'s contract.
 */
export function writeDraft(draft: PuzzleDraftV1): boolean {
  return writeSessionDraft(DRAFT_STORAGE_KEY, draft);
}

/** Remove the hand-off slot. Safe to call unconditionally. */
export function clearDraft(): void {
  clearSessionDraft(DRAFT_STORAGE_KEY);
}
