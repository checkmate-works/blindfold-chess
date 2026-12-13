import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';

import type { PositionMemoryDraftV1 } from '../position-memory/_lib/draft-storage';
import type { PuzzleDraftV1 } from '../puzzle/_lib/draft-storage';

/**
 * Conversions between a creation flow's hand-off slot (the sessionStorage
 * object that carries the form between steps) and the payload of a server
 * draft (`PositionDraftPayload`, the content stored in `position_drafts`).
 *
 * The slot holds editor UI state (open tab, board orientation, side-to-move
 * toggle) that the payload deliberately leaves out: it is per-device view
 * state, not part of the work. So slot → payload is lossy in that direction
 * only, and payload → slot returns the content fields for the caller to merge
 * into a slot with its own UI defaults.
 */

/** Optional tag fields of a slot: absent means "no tags", not "unknown". */
function tagFields(slot: { themeIds?: string[]; chunkIds?: string[]; forkedFromId?: string }) {
  return {
    themeIds: slot.themeIds ?? [],
    chunkIds: slot.chunkIds ?? [],
    forkedFromId: slot.forkedFromId ?? null,
  };
}

/** A position-memory slot as a draft payload. Position memory has no solution. */
export function memorySlotToPayload(slot: PositionMemoryDraftV1): PositionDraftPayload {
  return {
    version: 1,
    fen: slot.fen,
    title: slot.title,
    description: slot.description,
    ...tagFields(slot),
    solution: [],
  };
}

/**
 * A puzzle slot as a draft payload. The slot keeps moves and their notes in
 * two parallel arrays; the payload pairs them, and a move whose note was
 * never written (a shorter `notes` array) gets an empty note.
 */
export function puzzleSlotToPayload(slot: PuzzleDraftV1): PositionDraftPayload {
  return {
    version: 1,
    fen: slot.fen,
    title: slot.title,
    description: slot.description,
    ...tagFields(slot),
    solution: slot.moves.map((san, i) => ({ san, note: slot.notes[i] ?? '' })),
  };
}

/**
 * The content fields of a slot for a draft payload, for seeding a slot from
 * a draft loaded from the server. `forkedFromId` is omitted (not `undefined`)
 * when the draft is not a fork, matching how a slot written by the editor
 * looks; `moves` / `notes` are the solution unpaired again (both empty for
 * position memory).
 */
export function payloadToSlotFields(payload: PositionDraftPayload): {
  fen: string;
  title: string;
  description: string;
  themeIds: string[];
  chunkIds: string[];
  forkedFromId?: string;
  moves: string[];
  notes: string[];
} {
  return {
    fen: payload.fen,
    title: payload.title,
    description: payload.description,
    themeIds: [...payload.themeIds],
    chunkIds: [...payload.chunkIds],
    ...(payload.forkedFromId === null ? {} : { forkedFromId: payload.forkedFromId }),
    moves: payload.solution.map((m) => m.san),
    notes: payload.solution.map((m) => m.note),
  };
}
