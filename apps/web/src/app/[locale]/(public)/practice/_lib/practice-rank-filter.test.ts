import { describe, expect, it } from 'vitest';

import { PRACTICE_CATALOG } from './practice-catalog';
import { practiceFilterRanks } from './practice-rank-filter';

describe('practiceFilterRanks', () => {
  it('offers the ranks the practices belong to, lowest first, and none for the game ranks', () => {
    expect(practiceFilterRanks(PRACTICE_CATALOG.map((entry) => entry.menuType))).toEqual([
      'mukyu',
      '5kyu',
      '4kyu',
      '3kyu',
      '2kyu',
    ]);
  });

  it('leaves out a rank none of the given practices belongs to', () => {
    expect(practiceFilterRanks(['coordinate_quiz', 'puzzle'])).toEqual(['5kyu', '2kyu']);
  });
});
