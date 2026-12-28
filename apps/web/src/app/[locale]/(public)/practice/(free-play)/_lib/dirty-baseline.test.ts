import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { describe, expect, it } from 'vitest';

import { untouchedContentKey } from './dirty-baseline';

function payload(fen: string): PositionDraftPayload {
  return {
    version: 1,
    fen,
    title: 'T',
    description: '',
    themeIds: [],
    chunkIds: [],
    forkedFromId: null,
    solution: [],
  };
}

describe('untouchedContentKey', () => {
  it.each([
    ['White to move', '8/8/8/8/8/8/8/8 w - - 0 1'],
    ['Black to move', '8/8/8/8/8/8/8/8 b - - 0 1'],
  ])('takes a board without a piece as no position, %s', (_, fen) => {
    expect(untouchedContentKey(payload(fen))).toBe(untouchedContentKey(payload('')));
  });

  it.each([
    ['a piece on the board', '8/8/8/8/8/8/8/K6k w - - 0 1'],
    ['a FEN that cannot be read yet', 'rnbq'],
  ])('takes %s as a change', (_, fen) => {
    expect(untouchedContentKey(payload(fen))).not.toBe(untouchedContentKey(payload('')));
  });

  it('takes the side to move as a change once there are pieces', () => {
    expect(untouchedContentKey(payload('8/8/8/8/8/8/8/K6k b - - 0 1'))).not.toBe(
      untouchedContentKey(payload('8/8/8/8/8/8/8/K6k w - - 0 1'))
    );
  });
});
