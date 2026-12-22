import { describe, expect, it } from 'vitest';

import { lineFallbackTitle, lineMovesPreview } from './line-display-name';

const D4 = { moveNumber: 1, whiteMove: 'd4', blackMove: 'd5' };
const C4 = { moveNumber: 2, whiteMove: 'c4', blackMove: 'e6' };
const NC3 = { moveNumber: 3, whiteMove: 'Nc3' };

describe('lineMovesPreview', () => {
  it('shows the whole line when it fits', () => {
    expect(lineMovesPreview([D4, C4, NC3], 3)).toBe('1. d4 d5 2. c4 e6 3. Nc3');
  });

  it('marks a line that goes on', () => {
    expect(lineMovesPreview([D4, C4, NC3], 2)).toBe('1. d4 d5 2. c4 e6 …');
  });

  it('writes a line that starts with Black with three dots', () => {
    expect(lineMovesPreview([{ moveNumber: 1, blackMove: 'd5' }, C4], 2)).toBe('1... d5 2. c4 e6');
  });
});

describe('lineFallbackTitle', () => {
  it('uses the numeric title for a line without moves', () => {
    expect(lineFallbackTitle([], 'Line 3')).toBe('Line 3');
  });

  it('names a line by its first two move-pairs', () => {
    expect(lineFallbackTitle([D4, C4, NC3], 'Line 3')).toBe('1. d4 d5 2. c4 e6 …');
  });
});
