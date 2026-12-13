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
 * The position-memory creation **hand-off slot**: a sessionStorage slot that
 * carries the form between `/practice/position-memory/new` and
 * `/practice/position-memory/new/preview`. Single slot per browser — only one
 * position is authored at a time on this device. The slot name uses the
 * project's `blindfold_chess_` prefix (see sibling `session-storage-keys.ts`
 * in `practice/_lib/`) to keep the devtools storage inspector consistent.
 * Distinct from the puzzle slot key (`blindfold_chess_puzzle_draft`) so
 * authoring a puzzle and a position in two tabs never clobber each other.
 *
 * Not to be confused with a *draft*: in the authoring flows "draft" means the
 * unpublished work a signed-in author saved on the server (a
 * `position_drafts` row), which survives closing the tab and can be continued
 * on another device. This slot is tab-local scratch space that only moves the
 * form between steps; when the author has saved a draft, the slot also
 * carries its `draftId` / `draftRevision`.
 */
export const DRAFT_STORAGE_KEY = 'blindfold_chess_position_memory_draft';

/**
 * Schema-versioned hand-off slot payload. `version: 1` is the only currently
 * recognized schema; `readDraft` rejects any other version as corrupt and
 * clears the slot. Bumping the version is a deliberate breaking change —
 * in-flight slots are sacrificed at upgrade time — so new information is
 * added as optional fields instead of reshaping it.
 *
 * Simpler than the puzzle slot: a position-memory entry has no solution
 * moves, and its side-to-move IS the FEN's active color (position-memory has
 * no separate side-to-move control — see `PositionFormFields`), so the slot
 * stores neither `moves`/`notes` nor `sideToMove`. `activeTab` and `flipped`
 * are the board editor's UI state, persisted so a "Back to edit" round-trip
 * restores the same viewpoint.
 *
 * `themeIds` / `chunkIds` are optional (a slot may carry no tags), and
 * `forkedFromId` is optional and only present when authoring via `?from=`;
 * it rides through to `createPosition` and is re-validated server-side.
 *
 * `draftId` / `draftRevision` link the slot to a server-side draft once the
 * author has saved one; optional so slots written before server drafts
 * existed still hydrate. A slot that carries a `draftId` is restored only
 * when the page's `?draft=` names the same id; without `?draft=` only a slot
 * with no `draftId` is restored. Otherwise a tab that opened draft A could
 * pick up the leftovers of draft B (or of a draft already published) and
 * overwrite one with the other on the next save.
 */
export type PositionMemoryDraftV1 = {
  version: 1;
  fen: string;
  title: string;
  description: string;
  activeTab: EditorTab;
  flipped: boolean;
  themeIds?: string[];
  chunkIds?: string[];
  forkedFromId?: string;
  draftId?: string;
  draftRevision?: number;
};

function isPositionMemoryDraftV1(value: unknown): value is PositionMemoryDraftV1 {
  if (value === null || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (!hasCommonDraftFields(v)) return false;
  if (!hasOptionalTagFields(v)) return false;
  if (!hasOptionalDraftLink(v)) return false;
  return true;
}

/**
 * Read the hand-off slot from sessionStorage. Returns `null` (clearing the
 * slot on any corrupt payload) per `readSessionDraft`'s contract.
 */
export function readDraft(): PositionMemoryDraftV1 | null {
  return readSessionDraft(DRAFT_STORAGE_KEY, isPositionMemoryDraftV1);
}

/**
 * Write the hand-off slot. Returns `false` (caller surfaces an error and must not
 * navigate) per `writeSessionDraft`'s contract.
 */
export function writeDraft(draft: PositionMemoryDraftV1): boolean {
  return writeSessionDraft(DRAFT_STORAGE_KEY, draft);
}

/** Remove the hand-off slot. Safe to call unconditionally. */
export function clearDraft(): void {
  clearSessionDraft(DRAFT_STORAGE_KEY);
}
