import { describe, expect, it } from 'vitest';

import type { MoveOperationLog } from '@/lib/games/saved-game-types';

import { buildOpsRows } from './move-ops-alignment';

const LABELS = { peek: 'Peek', undo: 'Undo', hints: 'Hints', invalid: 'Illegal' };

const log = (overrides: Partial<MoveOperationLog> = {}): MoveOperationLog => ({
  inputMethod: 'text',
  peekCount: 0,
  undoCount: 0,
  movePeekCount: 0,
  ...overrides,
});

describe('buildOpsRows', () => {
  it('returns no rows when every counter is zero', () => {
    expect(buildOpsRows(log(), LABELS)).toEqual([]);
  });

  it('includes only the non-zero counters, in peek/undo/hints/invalid order', () => {
    const rows = buildOpsRows(log({ peekCount: 2, invalidCount: 1 }), LABELS);
    expect(rows).toEqual([
      { label: 'Peek', value: 2 },
      { label: 'Illegal', value: 1, attempts: undefined },
    ]);
  });

  it('attaches the rejected SAN texts as the invalid row attempts array (not pre-joined)', () => {
    const rows = buildOpsRows(log({ invalidCount: 2, invalidAttempts: ['Nf3', 'Bb4'] }), LABELS);
    expect(rows).toEqual([{ label: 'Illegal', value: 2, attempts: ['Nf3', 'Bb4'] }]);
  });

  it('omits attempts when invalidCount is set but no attempt texts were captured', () => {
    // Board mis-grabs bump the count but carry no SAN — invalidAttempts stays undefined.
    const rows = buildOpsRows(log({ invalidCount: 1 }), LABELS);
    expect(rows).toEqual([{ label: 'Illegal', value: 1, attempts: undefined }]);
  });
});
