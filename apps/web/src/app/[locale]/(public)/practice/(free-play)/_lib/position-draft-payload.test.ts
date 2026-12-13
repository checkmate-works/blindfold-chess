import { describe, expect, it } from 'vitest';

import type { PositionMemoryDraftV1 } from '../position-memory/_lib/draft-storage';
import type { PuzzleDraftV1 } from '../puzzle/_lib/draft-storage';
import {
  memorySlotToPayload,
  payloadToSlotFields,
  puzzleSlotToPayload,
} from './position-draft-payload';

const FEN = '8/8/8/8/8/8/8/K6k w - - 0 1';
const FORK_ID = '11111111-1111-4111-8111-111111111111';

function memorySlot(overrides: Partial<PositionMemoryDraftV1> = {}): PositionMemoryDraftV1 {
  return {
    version: 1,
    fen: FEN,
    title: 'T',
    description: 'D',
    activeTab: 'board',
    flipped: false,
    ...overrides,
  };
}

function puzzleSlot(overrides: Partial<PuzzleDraftV1> = {}): PuzzleDraftV1 {
  return {
    version: 1,
    fen: FEN,
    title: 'T',
    description: 'D',
    moves: [],
    notes: [],
    activeTab: 'fen',
    sideToMove: 'w',
    flipped: true,
    userFlipped: false,
    ...overrides,
  };
}

describe('memorySlotToPayload', () => {
  it('fills absent tags with empty lists, an absent fork source with null, and no solution', () => {
    expect(memorySlotToPayload(memorySlot())).toEqual({
      version: 1,
      fen: FEN,
      title: 'T',
      description: 'D',
      themeIds: [],
      chunkIds: [],
      forkedFromId: null,
      solution: [],
    });
  });

  it('keeps tags and the fork source, and leaves the slot link and UI state out', () => {
    const payload = memorySlotToPayload(
      memorySlot({
        themeIds: ['a'],
        chunkIds: ['b'],
        forkedFromId: FORK_ID,
        draftId: 'x',
        draftRevision: 2,
      })
    );
    expect(payload).toMatchObject({ themeIds: ['a'], chunkIds: ['b'], forkedFromId: FORK_ID });
    expect(payload).not.toHaveProperty('draftId');
    expect(payload).not.toHaveProperty('activeTab');
  });
});

describe('puzzleSlotToPayload', () => {
  it('pairs each move with its note and gives a missing note an empty string', () => {
    const payload = puzzleSlotToPayload(
      puzzleSlot({ moves: ['e4', 'e5', 'Nf3'], notes: ['best'] })
    );
    expect(payload.solution).toEqual([
      { san: 'e4', note: 'best' },
      { san: 'e5', note: '' },
      { san: 'Nf3', note: '' },
    ]);
  });
});

describe('payloadToSlotFields', () => {
  it('round-trips a puzzle slot through a payload', () => {
    const slot = puzzleSlot({
      moves: ['e4', 'e5'],
      notes: ['a', ''],
      themeIds: ['t'],
      chunkIds: [],
      forkedFromId: FORK_ID,
    });
    expect(payloadToSlotFields(puzzleSlotToPayload(slot))).toEqual({
      fen: FEN,
      title: 'T',
      description: 'D',
      themeIds: ['t'],
      chunkIds: [],
      forkedFromId: FORK_ID,
      moves: ['e4', 'e5'],
      notes: ['a', ''],
    });
  });

  it('omits forkedFromId when the draft is not a fork', () => {
    expect(payloadToSlotFields(memorySlotToPayload(memorySlot()))).not.toHaveProperty(
      'forkedFromId'
    );
  });
});
